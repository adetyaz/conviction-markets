/**
 * One-time devnet setup. Run from the app folder:  npx tsx scripts/setup-devnet.ts
 *
 * 1. Creates an admin keypair (settles markets, runs the faucet) if .env has none
 * 2. Makes sure it has devnet SOL
 * 3. Creates the test-USDC mint (6 decimals) with the admin as mint authority
 * 4. Writes ADMIN_SECRET_KEY, PUBLIC_RESOLVER and PUBLIC_USDC_MINT into .env
 */
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { createMint } from '@solana/spl-token';

const ENV = '.env';
if (!existsSync(ENV)) {
	copyFileSync('.env.example', ENV);
	console.log('Created .env from .env.example');
}

const parse = (text: string) =>
	Object.fromEntries(
		text
			.split(/\r?\n/)
			.filter((l) => l.includes('=') && !l.trim().startsWith('#'))
			.map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
	);

function setEnv(key: string, value: string) {
	const text = readFileSync(ENV, 'utf8');
	const line = `${key}=${value}`;
	const re = new RegExp(`^${key}=.*$`, 'm');
	writeFileSync(ENV, re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`);
}

const env = parse(readFileSync(ENV, 'utf8'));
const rpc = env.PUBLIC_RPC_URL || 'https://api.devnet.solana.com';
const conn = new Connection(rpc, 'confirmed');
console.log(`RPC: ${rpc.replace(/(api[-_]?key=)[^&]+/i, '$1***')}`);

// 1. Admin keypair
let admin: Keypair;
if (env.ADMIN_SECRET_KEY) {
	admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env.ADMIN_SECRET_KEY)));
	console.log(`Admin: ${admin.publicKey.toBase58()} (from .env)`);
} else {
	admin = Keypair.generate();
	setEnv('ADMIN_SECRET_KEY', JSON.stringify(Array.from(admin.secretKey)));
	console.log(`Admin: ${admin.publicKey.toBase58()} (new, saved to .env)`);
}
setEnv('PUBLIC_RESOLVER', admin.publicKey.toBase58());

// 2. Devnet SOL
const balance = await conn.getBalance(admin.publicKey);
console.log(`Admin balance: ${balance / LAMPORTS_PER_SOL} SOL`);
if (balance < 0.2 * LAMPORTS_PER_SOL) {
	try {
		const sig = await conn.requestAirdrop(admin.publicKey, LAMPORTS_PER_SOL);
		await conn.confirmTransaction(sig, 'confirmed');
		console.log('Airdropped 1 SOL');
	} catch {
		console.log(
			`\nAirdrop failed (devnet limits it). Get devnet SOL for this address at https://faucet.solana.com :\n  ${admin.publicKey.toBase58()}\nThen run this script again.`
		);
		process.exit(1);
	}
}

// 3. Test USDC mint
let mintOk = false;
if (env.PUBLIC_USDC_MINT) {
	try {
		mintOk = !!(await conn.getAccountInfo(new PublicKey(env.PUBLIC_USDC_MINT)));
	} catch {
		mintOk = false;
	}
}
if (mintOk) {
	console.log(`Test USDC mint: ${env.PUBLIC_USDC_MINT} (exists)`);
} else {
	const mint = await createMint(conn, admin, admin.publicKey, null, 6);
	setEnv('PUBLIC_USDC_MINT', mint.toBase58());
	console.log(`Test USDC mint: ${mint.toBase58()} (new, saved to .env)`);
}

console.log('\nDone. Still needed in .env: PUBLIC_PROGRAM_ID (after `anchor deploy`) and LLM_API_KEY.');
