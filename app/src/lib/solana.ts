import { Connection, PublicKey } from '@solana/web3.js';
import { PUBLIC_RPC_URL, PUBLIC_PROGRAM_ID, PUBLIC_USDC_MINT, PUBLIC_RESOLVER } from '$app/env/public';

export const RPC_URL = PUBLIC_RPC_URL || 'https://api.devnet.solana.com';

const key = (v: string, name: string) => {
	try {
		return v ? new PublicKey(v) : null;
	} catch {
		console.warn(`${name} is not a valid address`);
		return null;
	}
};

export const PROGRAM_ID = key(PUBLIC_PROGRAM_ID, 'PUBLIC_PROGRAM_ID');
export const USDC_MINT = key(PUBLIC_USDC_MINT, 'PUBLIC_USDC_MINT');
export const RESOLVER = key(PUBLIC_RESOLVER, 'PUBLIC_RESOLVER');

/** What's missing from .env before on-chain features work. */
export const missingConfig = [
	!PROGRAM_ID && 'PUBLIC_PROGRAM_ID',
	!USDC_MINT && 'PUBLIC_USDC_MINT',
	!RESOLVER && 'PUBLIC_RESOLVER'
].filter(Boolean) as string[];

let _conn: Connection | null = null;
export const connection = () => (_conn ??= new Connection(RPC_URL, 'confirmed'));

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
