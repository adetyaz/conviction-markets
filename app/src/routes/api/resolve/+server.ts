import { json, error } from '@sveltejs/kit';
import { PublicKey, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { admin } from '../../../lib/server/admin';
import { getPriceAtUsd, SUPPORTED } from '../../../lib/server/markets';
import { connection, PROGRAM_ID } from '../../../lib/solana';
import { fetchMarket, resolveIx, toPriceUnits } from '../../../lib/program';
import type { RequestHandler } from './$types';

/**
 * Settles an expired market at the CoinGecko price closest to its expiry.
 * Anyone can trigger it; only the admin key can sign, and the price comes from the server.
 * TODO: replace with on-chain Pyth verification.
 */
export const POST: RequestHandler = async ({ request }) => {
	const { market } = await request.json().catch(() => ({}));
	let marketKey: PublicKey;
	try {
		marketKey = new PublicKey(market);
	} catch {
		error(400, 'Invalid market address');
	}
	if (!PROGRAM_ID) error(500, 'PUBLIC_PROGRAM_ID is not set');

	const m = await fetchMarket(connection(), marketKey);
	if (!m) error(404, 'Market not found');
	if (m.outcome !== 'unresolved') error(409, 'Market is already settled');
	if (Date.now() / 1000 < Number(m.expiryTs)) error(409, 'Market has not expired yet');

	const kp = admin();
	if (!m.resolver.equals(kp.publicKey)) error(403, 'This server is not the resolver for that market');
	if (!SUPPORTED[m.assetSymbol]) error(422, `No price source for ${m.assetSymbol}`);

	try {
		const price = await getPriceAtUsd(m.assetSymbol, Number(m.expiryTs));
		const tx = new Transaction().add(
			resolveIx({
				programId: PROGRAM_ID,
				resolver: kp.publicKey,
				market: marketKey,
				finalPrice: toPriceUnits(price),
				void: false
			})
		);
		const signature = await sendAndConfirmTransaction(connection(), tx, [kp]);
		return json({ signature, price });
	} catch (e) {
		error(502, `Settlement failed: ${(e as Error).message}`);
	}
};
