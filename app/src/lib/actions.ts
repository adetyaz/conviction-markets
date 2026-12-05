/** On-chain actions shared by the home, market and "My bets" pages. Each returns the tx signature. */
import { Transaction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { wallet } from './wallet.svelte';
import { PROGRAM_ID, RESOLVER, USDC_MINT } from './solana';
import { betIx, claimIx, createMarketIx, toPriceUnits, toUsdcUnits, type MarketAccount, type Side } from './program';
import type { MarketParams } from './schema';

function signer() {
	if (!PROGRAM_ID) throw new Error('PUBLIC_PROGRAM_ID is not set in .env.');
	if (!wallet.publicKey) throw new Error('Connect a wallet first.');
	return { programId: PROGRAM_ID, user: wallet.publicKey };
}

export async function createMarket(m: MarketParams, expiryTs: number) {
	const { programId, user } = signer();
	if (!USDC_MINT || !RESOLVER) throw new Error('Set PUBLIC_USDC_MINT and PUBLIC_RESOLVER in .env (run npm run setup).');
	const { ix, market } = createMarketIx({
		programId,
		creator: user,
		resolver: RESOLVER,
		mint: USDC_MINT,
		marketId: BigInt(Date.now()),
		assetSymbol: m.asset_symbol,
		direction: m.direction,
		thresholdPrice: toPriceUnits(m.threshold_price_usd),
		expiryTs: BigInt(expiryTs),
		sourceUrl: m.source_url
	});
	const signature = await wallet.signAndSend(new Transaction().add(ix));
	return { signature, market };
}

export async function placeBet(m: MarketAccount, side: Side, amount: number) {
	const { programId, user } = signer();
	if (!(amount > 0)) throw new Error('Enter an amount above zero.');
	if ((wallet.usdc ?? 0) < amount) throw new Error('Not enough test USDC. Get 100 more from the faucet, then try again.');
	const ata = getAssociatedTokenAddressSync(m.mint, user);
	const tx = new Transaction().add(
		createAssociatedTokenAccountIdempotentInstruction(user, ata, user, m.mint),
		betIx({ programId, user, market: m.address, mint: m.mint, vault: m.vault, userToken: ata, side, amount: toUsdcUnits(amount) })
	);
	return wallet.signAndSend(tx);
}

export async function claimPayout(m: MarketAccount) {
	const { programId, user } = signer();
	const ata = getAssociatedTokenAddressSync(m.mint, user);
	const tx = new Transaction().add(
		createAssociatedTokenAccountIdempotentInstruction(user, ata, user, m.mint),
		claimIx({ programId, user, market: m.address, mint: m.mint, vault: m.vault, userToken: ata })
	);
	return wallet.signAndSend(tx);
}

/** Asks the server to settle with the CoinGecko price nearest the close. */
export async function settleMarket(m: MarketAccount): Promise<string> {
	const res = await fetch('/api/resolve', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ market: m.address.toBase58() })
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.message ?? `Unable to settle (HTTP ${res.status}). Try again.`);
	return data.signature as string;
}
