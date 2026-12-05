import { Keypair } from '@solana/web3.js';
import { ADMIN_SECRET_KEY } from '$app/env/private';

let _admin: Keypair | null = null;

/** The admin keypair: mint authority for test USDC and resolver for markets. */
export function admin(): Keypair {
	if (_admin) return _admin;
	if (!ADMIN_SECRET_KEY) throw new Error('ADMIN_SECRET_KEY is not set. Run scripts/setup-devnet.ts');
	try {
		_admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(ADMIN_SECRET_KEY)));
	} catch {
		throw new Error('ADMIN_SECRET_KEY must be a JSON array of 64 numbers');
	}
	return _admin;
}
