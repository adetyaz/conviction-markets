import { json, error } from '@sveltejs/kit';
import { PublicKey, Transaction } from '@solana/web3.js';
import {
	createAssociatedTokenAccountIdempotentInstruction,
	createMintToInstruction,
	getAssociatedTokenAddressSync
} from '@solana/spl-token';
import { admin } from '../../../lib/server/admin';
import { sendAndConfirm } from '../../../lib/send';
import { USDC_MINT } from '../../../lib/solana';
import { serverConnection } from '../../../lib/server/rpc';
import { toUsdcUnits } from '../../../lib/program';
import type { RequestHandler } from './$types';

const AMOUNT = 100;
const COOLDOWN_MS = 60_000;
const lastDrip = new Map<string, number>();

/** Mints 100 test USDC to the caller so anyone (judges included) can try betting. */
export const POST: RequestHandler = async ({ request }) => {
	const { owner } = await request.json().catch(() => ({}));
	let ownerKey: PublicKey;
	try {
		ownerKey = new PublicKey(owner);
	} catch {
		error(400, 'Invalid wallet address');
	}
	if (!USDC_MINT) error(500, 'PUBLIC_USDC_MINT is not set');

	const last = lastDrip.get(owner) ?? 0;
	if (Date.now() - last < COOLDOWN_MS) error(429, 'One faucet drip per minute. Try again shortly.');

	try {
		const kp = admin();
		const ata = getAssociatedTokenAddressSync(USDC_MINT, ownerKey);
		const tx = new Transaction().add(
			createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ata, ownerKey, USDC_MINT),
			createMintToInstruction(USDC_MINT, ata, kp.publicKey, toUsdcUnits(AMOUNT))
		);
		const conn = serverConnection();
		const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
		tx.recentBlockhash = blockhash;
		tx.feePayer = kp.publicKey;
		tx.sign(kp);
		const signature = await sendAndConfirm(conn, tx.serialize(), lastValidBlockHeight);
		lastDrip.set(owner, Date.now());
		return json({ signature, amount: AMOUNT });
	} catch (e) {
		error(502, `Faucet failed: ${(e as Error).message}`);
	}
};
