/**
 * Hand-written client for the conviction_markets Anchor program.
 * No IDL needed: instruction data and accounts are Borsh-encoded here,
 * and checked byte-for-byte against the Rust program in the tests.
 */
import { Buffer } from 'buffer';
import { PublicKey, SystemProgram, TransactionInstruction, type Connection } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import bs58 from 'bs58';

/** Prices on-chain are USD × 10^9 (keeps precision for small tokens like BONK). */
export const PRICE_DECIMALS = 9;
/** Test USDC has 6 decimals. */
export const USDC_DECIMALS = 6;

export const toPriceUnits = (usd: number) => BigInt(Math.round(usd * 10 ** PRICE_DECIMALS));
export const fromPriceUnits = (v: bigint) => Number(v) / 10 ** PRICE_DECIMALS;
export const toUsdcUnits = (usdc: number) => BigInt(Math.round(usdc * 10 ** USDC_DECIMALS));
export const fromUsdcUnits = (v: bigint) => Number(v) / 10 ** USDC_DECIMALS;

const DISC = {
	createMarket: [103, 226, 97, 235, 200, 188, 251, 254],
	bet: [94, 203, 166, 126, 20, 243, 169, 82],
	resolve: [246, 150, 236, 206, 108, 63, 58, 10],
	claim: [62, 198, 214, 193, 213, 159, 108, 210],
	market: [219, 190, 213, 55, 0, 227, 198, 154],
	position: [170, 188, 143, 228, 122, 64, 247, 208]
};

export type Direction = 'up' | 'down';
export type Side = 'yes' | 'no';
export type Outcome = 'unresolved' | 'yes' | 'no' | 'void';
const OUTCOMES: Outcome[] = ['unresolved', 'yes', 'no', 'void'];

// ---------- Borsh writer / reader ----------

class Writer {
	private parts: Uint8Array[] = [];
	bytes(b: number[] | Uint8Array) {
		this.parts.push(Uint8Array.from(b));
		return this;
	}
	u8(v: number) {
		return this.bytes([v]);
	}
	u64(v: bigint) {
		const b = new Uint8Array(8);
		new DataView(b.buffer).setBigUint64(0, v, true);
		return this.bytes(b);
	}
	i64(v: bigint) {
		const b = new Uint8Array(8);
		new DataView(b.buffer).setBigInt64(0, v, true);
		return this.bytes(b);
	}
	bool(v: boolean) {
		return this.u8(v ? 1 : 0);
	}
	string(s: string) {
		const enc = new TextEncoder().encode(s);
		const len = new Uint8Array(4);
		new DataView(len.buffer).setUint32(0, enc.length, true);
		return this.bytes(len).bytes(enc);
	}
	done(): Buffer {
		return Buffer.concat(this.parts.map((p) => Buffer.from(p)));
	}
}

class Reader {
	private o = 0;
	private view: DataView;
	constructor(private b: Uint8Array) {
		this.view = new DataView(b.buffer, b.byteOffset, b.byteLength);
	}
	skip(n: number) {
		this.o += n;
		return this;
	}
	u8() {
		return this.b[this.o++];
	}
	bool() {
		return this.u8() === 1;
	}
	u64() {
		const v = this.view.getBigUint64(this.o, true);
		this.o += 8;
		return v;
	}
	i64() {
		const v = this.view.getBigInt64(this.o, true);
		this.o += 8;
		return v;
	}
	pubkey() {
		const k = new PublicKey(this.b.subarray(this.o, this.o + 32));
		this.o += 32;
		return k;
	}
	string() {
		const len = this.view.getUint32(this.o, true);
		this.o += 4;
		const s = new TextDecoder().decode(this.b.subarray(this.o, this.o + len));
		this.o += len;
		return s;
	}
}

// ---------- PDAs ----------

const u64le = (v: bigint) => {
	const b = new Uint8Array(8);
	new DataView(b.buffer).setBigUint64(0, v, true);
	return b;
};

export function marketPda(programId: PublicKey, creator: PublicKey, marketId: bigint) {
	return PublicKey.findProgramAddressSync(
		[Buffer.from('market'), creator.toBuffer(), Buffer.from(u64le(marketId))],
		programId
	)[0];
}
export function vaultPda(programId: PublicKey, market: PublicKey) {
	return PublicKey.findProgramAddressSync([Buffer.from('vault'), market.toBuffer()], programId)[0];
}
export function positionPda(programId: PublicKey, market: PublicKey, user: PublicKey) {
	return PublicKey.findProgramAddressSync(
		[Buffer.from('position'), market.toBuffer(), user.toBuffer()],
		programId
	)[0];
}

// ---------- Instructions ----------

export function createMarketIx(a: {
	programId: PublicKey;
	creator: PublicKey;
	resolver: PublicKey;
	mint: PublicKey;
	marketId: bigint;
	assetSymbol: string;
	direction: Direction;
	thresholdPrice: bigint; // USD × 10^9
	expiryTs: bigint;
	sourceUrl: string;
}) {
	const market = marketPda(a.programId, a.creator, a.marketId);
	const vault = vaultPda(a.programId, market);
	const data = new Writer()
		.bytes(DISC.createMarket)
		.u64(a.marketId)
		.string(a.assetSymbol)
		.u8(a.direction === 'up' ? 0 : 1)
		.u64(a.thresholdPrice)
		.i64(a.expiryTs)
		.string(a.sourceUrl)
		.done();
	const ix = new TransactionInstruction({
		programId: a.programId,
		keys: [
			{ pubkey: a.creator, isSigner: true, isWritable: true },
			{ pubkey: a.resolver, isSigner: false, isWritable: false },
			{ pubkey: a.mint, isSigner: false, isWritable: false },
			{ pubkey: market, isSigner: false, isWritable: true },
			{ pubkey: vault, isSigner: false, isWritable: true },
			{ pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
			{ pubkey: SystemProgram.programId, isSigner: false, isWritable: false }
		],
		data
	});
	return { ix, market, vault };
}

export function betIx(a: {
	programId: PublicKey;
	user: PublicKey;
	market: PublicKey;
	mint: PublicKey;
	vault: PublicKey;
	userToken: PublicKey;
	side: Side;
	amount: bigint;
}) {
	return new TransactionInstruction({
		programId: a.programId,
		keys: [
			{ pubkey: a.user, isSigner: true, isWritable: true },
			{ pubkey: a.market, isSigner: false, isWritable: true },
			{ pubkey: a.mint, isSigner: false, isWritable: false },
			{ pubkey: a.vault, isSigner: false, isWritable: true },
			{ pubkey: a.userToken, isSigner: false, isWritable: true },
			{ pubkey: positionPda(a.programId, a.market, a.user), isSigner: false, isWritable: true },
			{ pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
			{ pubkey: SystemProgram.programId, isSigner: false, isWritable: false }
		],
		data: new Writer()
			.bytes(DISC.bet)
			.u8(a.side === 'yes' ? 0 : 1)
			.u64(a.amount)
			.done()
	});
}

export function resolveIx(a: {
	programId: PublicKey;
	resolver: PublicKey;
	market: PublicKey;
	finalPrice: bigint;
	void: boolean;
}) {
	return new TransactionInstruction({
		programId: a.programId,
		keys: [
			{ pubkey: a.resolver, isSigner: true, isWritable: false },
			{ pubkey: a.market, isSigner: false, isWritable: true }
		],
		data: new Writer().bytes(DISC.resolve).u64(a.finalPrice).bool(a.void).done()
	});
}

export function claimIx(a: {
	programId: PublicKey;
	user: PublicKey;
	market: PublicKey;
	mint: PublicKey;
	vault: PublicKey;
	userToken: PublicKey;
}) {
	return new TransactionInstruction({
		programId: a.programId,
		keys: [
			{ pubkey: a.user, isSigner: true, isWritable: false },
			{ pubkey: a.market, isSigner: false, isWritable: false },
			{ pubkey: a.mint, isSigner: false, isWritable: false },
			{ pubkey: a.vault, isSigner: false, isWritable: true },
			{ pubkey: a.userToken, isSigner: false, isWritable: true },
			{ pubkey: positionPda(a.programId, a.market, a.user), isSigner: false, isWritable: true },
			{ pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }
		],
		data: Buffer.from(DISC.claim)
	});
}

// ---------- Accounts ----------

export interface MarketAccount {
	address: PublicKey;
	creator: PublicKey;
	resolver: PublicKey;
	mint: PublicKey;
	vault: PublicKey;
	marketId: bigint;
	assetSymbol: string;
	direction: Direction;
	thresholdPrice: bigint;
	createdTs: bigint;
	expiryTs: bigint;
	sourceUrl: string;
	yesPool: bigint;
	noPool: bigint;
	outcome: Outcome;
	finalPrice: bigint;
}

export interface PositionAccount {
	user: PublicKey;
	market: PublicKey;
	yesAmount: bigint;
	noAmount: bigint;
	claimed: boolean;
}

const hasDisc = (data: Uint8Array, disc: number[]) => disc.every((b, i) => data[i] === b);

export function decodeMarket(address: PublicKey, data: Uint8Array): MarketAccount {
	if (!hasDisc(data, DISC.market)) throw new Error('Not a Market account');
	const r = new Reader(data).skip(8);
	return {
		address,
		creator: r.pubkey(),
		resolver: r.pubkey(),
		mint: r.pubkey(),
		vault: r.pubkey(),
		marketId: r.u64(),
		assetSymbol: r.string(),
		direction: r.u8() === 0 ? 'up' : 'down',
		thresholdPrice: r.u64(),
		createdTs: r.i64(),
		expiryTs: r.i64(),
		sourceUrl: r.string(),
		yesPool: r.u64(),
		noPool: r.u64(),
		outcome: OUTCOMES[r.u8()],
		finalPrice: r.u64()
	};
}

export function decodePosition(data: Uint8Array): PositionAccount {
	if (!hasDisc(data, DISC.position)) throw new Error('Not a Position account');
	const r = new Reader(data).skip(8);
	return {
		user: r.pubkey(),
		market: r.pubkey(),
		yesAmount: r.u64(),
		noAmount: r.u64(),
		claimed: r.bool()
	};
}

export async function fetchMarkets(connection: Connection, programId: PublicKey) {
	const accounts = await connection.getProgramAccounts(programId, {
		filters: [{ memcmp: { offset: 0, bytes: bs58.encode(Uint8Array.from(DISC.market)) } }]
	});
	return accounts
		.map((a) => decodeMarket(a.pubkey, a.account.data))
		.sort((x, y) => Number(y.createdTs - x.createdTs));
}

export async function fetchMarket(connection: Connection, address: PublicKey) {
	const info = await connection.getAccountInfo(address);
	return info ? decodeMarket(address, info.data) : null;
}

export async function fetchPosition(connection: Connection, programId: PublicKey, market: PublicKey, user: PublicKey) {
	const info = await connection.getAccountInfo(positionPda(programId, market, user));
	return info ? decodePosition(info.data) : null;
}

/** Every position a wallet holds. Position layout: 8-byte discriminator, then `user` (32 bytes). */
export async function fetchPositionsByUser(connection: Connection, programId: PublicKey, user: PublicKey) {
	const accounts = await connection.getProgramAccounts(programId, {
		filters: [
			{ memcmp: { offset: 0, bytes: bs58.encode(Uint8Array.from(DISC.position)) } },
			{ memcmp: { offset: 8, bytes: user.toBase58() } }
		]
	});
	return accounts.map((a) => decodePosition(a.account.data));
}

/** Every position in the program, in one RPC call. */
export async function fetchAllPositions(connection: Connection, programId: PublicKey) {
	const accounts = await connection.getProgramAccounts(programId, {
		filters: [{ memcmp: { offset: 0, bytes: bs58.encode(Uint8Array.from(DISC.position)) } }]
	});
	return accounts.map((a) => decodePosition(a.account.data));
}

/** Several markets in one RPC call (100 max per call). Missing accounts are dropped. */
export async function fetchMarketsByAddress(connection: Connection, addresses: PublicKey[]) {
	const out: MarketAccount[] = [];
	for (let i = 0; i < addresses.length; i += 100) {
		const batch = addresses.slice(i, i + 100);
		const infos = await connection.getMultipleAccountsInfo(batch);
		infos.forEach((info, j) => {
			if (info) out.push(decodeMarket(batch[j], info.data));
		});
	}
	return out;
}

// ---------- Helpers for the UI ----------

export function marketQuestion(m: Pick<MarketAccount, 'assetSymbol' | 'direction' | 'thresholdPrice' | 'expiryTs'>) {
	const price = fromPriceUnits(m.thresholdPrice);
	const cmp = m.direction === 'up' ? 'at or above' : 'at or below';
	const when = new Date(Number(m.expiryTs) * 1000).toLocaleString('en-US', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});
	return `Will ${m.assetSymbol} be ${cmp} $${price.toLocaleString('en-US', { maximumFractionDigits: price < 1 ? 9 : 2 })} on ${when}?`;
}

/** Implied YES probability from the pools (0–1). 0.5 when empty. */
export function yesOdds(m: Pick<MarketAccount, 'yesPool' | 'noPool'>) {
	const total = m.yesPool + m.noPool;
	return total === 0n ? 0.5 : Number(m.yesPool) / Number(total);
}

/** What a winning position would be paid, matching the program's math. */
export function payoutFor(m: MarketAccount, p: PositionAccount): bigint {
	const total = m.yesPool + m.noPool;
	if (m.outcome === 'void') return p.yesAmount + p.noAmount;
	if (m.outcome === 'yes') return m.yesPool === 0n ? 0n : (p.yesAmount * total) / m.yesPool;
	if (m.outcome === 'no') return m.noPool === 0n ? 0n : (p.noAmount * total) / m.noPool;
	return 0n;
}
