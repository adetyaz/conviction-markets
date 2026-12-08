/**
 * End-to-end test of every feature against devnet, through the running app.
 * Transactions go through the app's /api/rpc relay, the same path the browser uses,
 * and use the same instruction builders and sender as the browser (lib/program.ts, lib/send.ts).
 *
 *   npx tsx scripts/e2e.ts            (app must be running on APP, default http://127.0.0.1:5173)
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import {
	betIx, claimIx, createMarketIx, fetchMarket, fetchMarkets, fetchPosition, fetchPositionsByUser,
	fetchMarketsByAddress, fetchAllPositions, fromUsdcUnits, toPriceUnits, toUsdcUnits, payoutFor, type MarketAccount, type Side
} from '../src/lib/program';
import type { MarketParams } from '../src/lib/schema';
import { sendAndConfirm } from '../src/lib/send';
import { friendlyError } from '../src/lib/errors';
import { callerStats } from '../src/lib/callers';

setDefaultAutoSelectFamilyAttemptTimeout(2000);

const APP = process.env.APP ?? 'http://127.0.0.1:5173';
const env = Object.fromEntries(
	readFileSync(new URL('../.env', import.meta.url), 'utf8')
		.split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const PROGRAM_ID = new PublicKey(env.PUBLIC_PROGRAM_ID);
const MINT = new PublicKey(env.PUBLIC_USDC_MINT);
const RESOLVER = new PublicKey(env.PUBLIC_RESOLVER);
const conn = new Connection(`${APP}/api/rpc`, 'confirmed');

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<string | void>) {
	const t = Date.now();
	try {
		const note = await fn();
		passed++;
		console.log(`PASS  ${name}${note ? ` — ${note}` : ''} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
	} catch (e) {
		failures.push(name);
		console.log(`FAIL  ${name} — ${(e as Error).message}`);
	}
}
function assert(cond: unknown, msg: string): asserts cond {
	if (!cond) throw new Error(msg);
}
const post = async (path: string, body: unknown) => {
	const res = await fetch(`${APP}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
	return { status: res.status, data: await res.json().catch(() => ({})) };
};
async function send(tx: Transaction, signer: Keypair) {
	const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
	tx.recentBlockhash = blockhash;
	tx.feePayer = signer.publicKey;
	tx.sign(signer);
	return sendAndConfirm(conn, tx.serialize(), lastValidBlockHeight);
}
/** Runs fn, expects it to fail, returns the message the user would see. */
async function expectFail(fn: () => Promise<unknown>) {
	try {
		await fn();
	} catch (e) {
		return friendlyError(e);
	}
	throw new Error('expected a failure but it succeeded');
}
const usdc = async (owner: PublicKey) => {
	try {
		return Number((await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MINT, owner))).value.uiAmount);
	} catch {
		return 0;
	}
};
const bet = (m: MarketAccount, user: Keypair, side: Side, amount: number) => {
	const ata = getAssociatedTokenAddressSync(m.mint, user.publicKey);
	return send(new Transaction().add(
		createAssociatedTokenAccountIdempotentInstruction(user.publicKey, ata, user.publicKey, m.mint),
		betIx({ programId: PROGRAM_ID, user: user.publicKey, market: m.address, mint: m.mint, vault: m.vault, userToken: ata, side, amount: toUsdcUnits(amount) })
	), user);
};
const claim = (m: MarketAccount, user: Keypair) => {
	const ata = getAssociatedTokenAddressSync(m.mint, user.publicKey);
	return send(new Transaction().add(
		createAssociatedTokenAccountIdempotentInstruction(user.publicKey, ata, user.publicKey, m.mint),
		claimIx({ programId: PROGRAM_ID, user: user.publicKey, market: m.address, mint: m.mint, vault: m.vault, userToken: ata })
	), user);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
const deployer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, 'utf8'))));
const alice = Keypair.generate(); // makes her own call and stakes on it (Back)
const bob = Keypair.generate(); // fades Alice, backs the faded caller
const carol = Keypair.generate(); // fades someone's post
const tag = Math.random().toString(36).slice(2, 8);
const CALLER = `e2e_c_${tag}`; // Alice's handle
const POSTER = `e2e_p_${tag}`; // the account whose post Carol fades
const POST_URL = `https://x.com/${POSTER}/status/1867000000000000001`;
const name = (k: Keypair) => (k === alice ? 'Alice' : k === bob ? 'Bob' : 'Carol');

/** Same transaction the app sends: create the market and stake on it at once. */
async function openMarket(opener: Keypair, m: MarketParams, side: Side, stakeAmt: number, closesIn: number) {
	const { ix, market, vault } = createMarketIx({
		programId: PROGRAM_ID, creator: opener.publicKey, resolver: RESOLVER, mint: MINT, marketId: BigInt(Date.now()),
		assetSymbol: m.asset_symbol, direction: m.direction, thresholdPrice: toPriceUnits(m.threshold_price_usd),
		expiryTs: BigInt(Math.floor(Date.now() / 1000) + closesIn), sourceUrl: m.source_url
	});
	const ata = getAssociatedTokenAddressSync(MINT, opener.publicKey);
	const sig = await send(new Transaction().add(
		ix,
		createAssociatedTokenAccountIdempotentInstruction(opener.publicKey, ata, opener.publicKey, MINT),
		betIx({ programId: PROGRAM_ID, user: opener.publicKey, market, mint: MINT, vault, userToken: ata, side, amount: toUsdcUnits(stakeAmt) })
	), opener);
	return { market, sig };
}

console.log(`App: ${APP}\nAlice ${alice.publicKey.toBase58()} (@${CALLER})\nBob   ${bob.publicKey.toBase58()}\nCarol ${carol.publicKey.toBase58()}\n`);

console.log('--- Pages');
for (const p of ['/', '/markets', '/callers', '/portfolio', '/how-it-works']) {
	await check(`page ${p} loads`, async () => {
		const r = await fetch(`${APP}${p}`);
		assert(r.status === 200, `HTTP ${r.status}`);
	});
}
await check('unknown page shows 404', async () => {
	const r = await fetch(`${APP}/does-not-exist`);
	assert(r.status === 404, `HTTP ${r.status}`);
});
await check('home page offers Make a call and Fade a call', async () => {
	const html = await (await fetch(`${APP}/`)).text();
	assert(html.includes('Make a call') && html.includes('Fade a call'), 'buttons missing');
});
await check('footer RPC status is Connected', async () => {
	const html = await (await fetch(`${APP}/`)).text();
	assert(html.includes('Connected'), 'footer does not say Connected');
});
await check('RPC key is not sent to the browser', async () => {
	const html = await (await fetch(`${APP}/`)).text();
	assert(!html.includes('api_key') && !html.includes('orbitflare'), 'RPC URL found in page');
});
await check('RPC relay answers', async () => `slot ${await conn.getSlot()}`);

console.log('\n--- Make a call: prices and checks');
let spot = 0;
await check('live prices for every coin', async () => {
	const r = await fetch(`${APP}/api/prices`);
	const data = await r.json();
	assert(r.status === 200, `HTTP ${r.status}: ${data.message}`);
	assert(data.assets.length === 6 && data.assets.every((a: { price: number | null }) => a.price! > 0), 'missing prices');
	spot = data.assets.find((a: { symbol: string }) => a.symbol === 'SOL').price;
	return data.assets.map((a: { symbol: string; price: number }) => `${a.symbol} $${a.price}`).join(', ');
});
let makeParams: MarketParams | null = null;
await check('a valid call is accepted', async () => {
	const { status, data } = await post('/api/call', { asset_symbol: 'SOL', direction: 'up', target_price: Math.round(spot * 1.5), timeframe_days: 7, handle: `@${CALLER}` });
	assert(status === 200, `HTTP ${status}: ${data.message}`);
	makeParams = data.market;
	assert(makeParams!.source_url === `https://x.com/${CALLER}`, `source ${makeParams!.source_url}`);
	return makeParams!.question;
});
await check('a call that is already true is refused', async () => {
	const { status, data } = await post('/api/call', { asset_symbol: 'SOL', direction: 'up', target_price: Math.max(1, Math.floor(spot / 2)), timeframe_days: 7 });
	assert(status === 422, `HTTP ${status}`);
	return data.message;
});
await check('an unsupported coin is refused', async () => {
	const { status, data } = await post('/api/call', { asset_symbol: 'PEPE', direction: 'up', target_price: 1, timeframe_days: 7 });
	assert(status === 422, `HTTP ${status}`);
	return data.message;
});
await check('a bad handle is refused', async () => {
	const { status, data } = await post('/api/call', { asset_symbol: 'SOL', direction: 'up', target_price: spot * 2, timeframe_days: 7, handle: 'not a handle!' });
	assert(status === 400, `HTTP ${status}`);
	return data.message;
});
await check('a bad close date is refused', async () => {
	const { status } = await post('/api/call', { asset_symbol: 'SOL', direction: 'up', target_price: spot * 2, timeframe_days: 0 });
	assert(status === 400, `HTTP ${status}`);
});

console.log('\n--- Fade a call: reading posts');
let fadeParams: MarketParams | null = null;
await check('bullish post becomes a market', async () => {
	const { status, data } = await post('/api/extract', { text: '$SOL to 300 by end of month, loading up here', url: POST_URL });
	assert(status === 200, `HTTP ${status}: ${data.message}`);
	const r = data.calls.find((c: { market: unknown }) => c.market);
	assert(r, 'no market in response');
	fadeParams = r.market;
	assert(r.market.asset_symbol === 'SOL' && r.market.direction === 'up', `got ${r.market.asset_symbol} ${r.market.direction}`);
	return `SOL ▲ $${r.market.threshold_price_usd}, spot $${r.market.spot_price_usd}`;
});
await check('bearish post', async () => {
	const { status, data } = await post('/api/extract', { text: 'ETH is going to dump to 2000 this week, shorting', url: '' });
	assert(status === 200, `HTTP ${status}: ${data.message}`);
	assert(data.calls[0]?.call.direction === 'down', `direction ${data.calls[0]?.call.direction}`);
	return `${data.calls[0].call.asset_symbol} ▼ ${data.calls[0].market ? 'market' : data.calls[0].skipped_reason}`;
});
await check('unsupported asset is skipped with a reason', async () => {
	const { status, data } = await post('/api/extract', { text: '$PEPE to the moon, 10x by next month', url: '' });
	assert(status === 200, `HTTP ${status}: ${data.message}`);
	assert(data.calls[0] && !data.calls[0].market && data.calls[0].skipped_reason, 'expected a skipped call');
	return data.calls[0].skipped_reason;
});
await check('post with no call returns no calls', async () => {
	const { status, data } = await post('/api/extract', { text: 'gm everyone, beautiful day for a walk', url: '' });
	assert(status === 200, `HTTP ${status}: ${data.message}`);
	assert(data.calls.length === 0, `${data.calls.length} calls`);
});
await check('empty post is rejected', async () => {
	const { status } = await post('/api/extract', { text: '  ' });
	assert(status === 400, `HTTP ${status}`);
});
await check('over-long post is rejected', async () => {
	const { status } = await post('/api/extract', { text: 'x'.repeat(2001) });
	assert(status === 400, `HTTP ${status}`);
});

console.log('\n--- Wallets and faucet');
await check('fund test wallets with devnet SOL', async () => {
	await send(new Transaction().add(
		...[alice, bob, carol].map((k) => SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: k.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL }))
	), deployer);
});
for (const kp of [alice, bob, carol]) {
	await check(`faucet gives ${name(kp)} 100 tUSDC`, async () => {
		const { status, data } = await post('/api/faucet', { owner: kp.publicKey.toBase58() });
		assert(status === 200, `HTTP ${status}: ${data.message}`);
		const bal = await usdc(kp.publicKey);
		assert(bal === 100, `balance ${bal}`);
	});
}
await check('faucet twice in a minute is refused', async () => {
	const { status } = await post('/api/faucet', { owner: alice.publicKey.toBase58() });
	assert(status === 429, `HTTP ${status}`);
});
await check('faucet rejects a bad address', async () => {
	const { status } = await post('/api/faucet', { owner: 'not-an-address' });
	assert(status === 400, `HTTP ${status}`);
});

console.log('\n--- Open markets with a stake (one transaction each)');
let callMkt: MarketAccount | null = null;
let fadeMkt: MarketAccount | null = null;
await check('Alice makes a call and stakes 20 on it', async () => {
	assert(makeParams, 'no params');
	const { market, sig } = await openMarket(alice, makeParams, 'yes', 20, 55);
	callMkt = await fetchMarket(conn, market);
	assert(callMkt && fromUsdcUnits(callMkt.yesPool) === 20 && callMkt.noPool === 0n, 'pool is not Back 20');
	assert((await usdc(alice.publicKey)) === 80, 'balance not 80');
	return `${market.toBase58()} tx ${sig.slice(0, 12)}…`;
});
await check('Carol fades a post and stakes 15 against it', async () => {
	assert(fadeParams, 'no params');
	const { market } = await openMarket(carol, fadeParams, 'no', 15, 55);
	fadeMkt = await fetchMarket(conn, market);
	assert(fadeMkt && fromUsdcUnits(fadeMkt.noPool) === 15 && fadeMkt.yesPool === 0n, 'pool is not Fade 15');
	return market.toBase58();
});
await check('opening with more than your balance fails and opens nothing', async () => {
	const before = (await fetchMarkets(conn, PROGRAM_ID)).length;
	const msg = await expectFail(() => openMarket(carol, fadeParams!, 'no', 1000, 55));
	assert((await fetchMarkets(conn, PROGRAM_ID)).length === before, 'a market was created anyway');
	return msg;
});
await check('both market pages load', async () => {
	for (const m of [callMkt!, fadeMkt!]) {
		const r = await fetch(`${APP}/markets/${m.address.toBase58()}`);
		assert(r.status === 200, `HTTP ${r.status}`);
	}
});

await check('share preview: X card tags and image', async () => {
	const html = await (await fetch(`${APP}/markets/${callMkt!.address.toBase58()}`)).text();
	assert(html.includes('twitter:card') && html.includes(`/markets/${callMkt!.address.toBase58()}/og.png`), 'card tags missing');
	assert(html.includes(`@${CALLER}`), 'caller missing from preview title');
	const img = await fetch(`${APP}/markets/${callMkt!.address.toBase58()}/og.png`);
	assert(img.status === 200 && img.headers.get('content-type') === 'image/png', `image HTTP ${img.status}`);
	return `${(await img.arrayBuffer()).byteLength} byte PNG`;
});
console.log('\n--- Back and fade');
await check('Bob fades Alice with 10', async () => {
	await bet(callMkt!, bob, 'no', 10);
	await bet(callMkt!, bob, 'no', 5);
	callMkt = await fetchMarket(conn, callMkt!.address);
	assert(fromUsdcUnits(callMkt!.noPool) === 15, `fade pool ${callMkt!.noPool}`);
	return 'two bets: pools Back 20 / Fade 15';
});
await check('Bob backs the faded caller with 5', async () => {
	await bet(fadeMkt!, bob, 'yes', 5);
	fadeMkt = await fetchMarket(conn, fadeMkt!.address);
	assert(fromUsdcUnits(fadeMkt!.yesPool) === 5, 'back pool not 5');
});
await check('betting more than your balance fails cleanly', async () => expectFail(() => bet(callMkt!, bob, 'no', 1000)));
await check('settling before close is refused', async () => {
	const { status, data } = await post('/api/resolve', { market: callMkt!.address.toBase58() });
	assert(status === 409, `HTTP ${status}`);
	return data.message;
});
await check('claiming before settlement fails cleanly', async () => {
	const msg = await expectFail(() => claim(callMkt!, alice));
	assert(msg.includes('settle'), msg);
	return msg;
});

const wait = Math.max(Number(callMkt?.expiryTs ?? 0), Number(fadeMkt?.expiryTs ?? 0)) * 1000 - Date.now() + 3000;
if (wait > 0) {
	console.log(`\n... waiting ${Math.ceil(wait / 1000)} s for the markets to close`);
	await sleep(wait);
}

console.log('\n--- After close');
await check('betting after close fails cleanly', async () => {
	const msg = await expectFail(() => bet(callMkt!, bob, 'no', 1));
	assert(msg.includes('closed'), msg);
	return msg;
});
for (const [label, get, set] of [
	['Alice’s call', () => callMkt!, (m: MarketAccount) => (callMkt = m)],
	['Carol’s fade', () => fadeMkt!, (m: MarketAccount) => (fadeMkt = m)]
] as const) {
	await check(`settle ${label}`, async () => {
		const { status, data } = await post('/api/resolve', { market: get().address.toBase58() });
		assert(status === 200, `HTTP ${status}: ${data.message}`);
		const m = (await fetchMarket(conn, get().address))!;
		set(m);
		assert(m.outcome !== 'unresolved', 'still unresolved');
		return `price $${data.price} → call ${m.outcome === 'yes' ? 'right' : m.outcome === 'no' ? 'wrong' : 'void'}`;
	});
}
await check('settling twice is refused', async () => {
	const { status } = await post('/api/resolve', { market: callMkt!.address.toBase58() });
	assert(status === 409, `HTTP ${status}`);
});

const winnersOf = (m: MarketAccount, backers: Keypair[], faders: Keypair[]) =>
	m.outcome === 'yes' ? { win: backers, lose: faders } : { win: faders, lose: backers };
for (const [m, backers, faders] of [
	[() => callMkt!, [alice], [bob]],
	[() => fadeMkt!, [bob], [carol]]
] as const) {
	const { win, lose } = winnersOf(m(), [...backers], [...faders]);
	for (const w of win) {
		await check(`${name(w)} claims on ${m().sourceUrl.includes(CALLER) ? 'Alice’s call' : 'Carol’s fade'}`, async () => {
			const pos = await fetchPosition(conn, PROGRAM_ID, m().address, w.publicKey);
			const expected = fromUsdcUnits(payoutFor(m(), pos!));
			const before = await usdc(w.publicKey);
			await claim(m(), w);
			const gained = (await usdc(w.publicKey)) - before;
			assert(Math.abs(gained - expected) < 0.000001, `gained ${gained}, expected ${expected}`);
			return `+${gained} tUSDC`;
		});
		await check(`${name(w)} claiming twice fails cleanly`, async () => expectFail(() => claim(m(), w)));
	}
	for (const l of lose) {
		await check(`${name(l)} (losing side) has nothing to claim`, async () => expectFail(() => claim(m(), l)));
	}
}

console.log('\n--- My bets, markets list, scoreboard');
await check('My bets lists Bob’s two positions', async () => {
	const positions = await fetchPositionsByUser(conn, PROGRAM_ID, bob.publicKey);
	assert(positions.length === 2, `${positions.length} positions`);
	const ms = await fetchMarketsByAddress(conn, positions.map((p) => p.market));
	assert(ms.length === 2, 'markets not loaded');
});
await check('markets list includes both new markets', async () => {
	const all = await fetchMarkets(conn, PROGRAM_ID);
	assert(all.some((m) => m.address.equals(callMkt!.address)) && all.some((m) => m.address.equals(fadeMkt!.address)), 'not listed');
	return `${all.length} markets on chain`;
});
await check('scoreboard counts Alice’s stake and result', async () => {
	const [ms, ps] = await Promise.all([fetchMarkets(conn, PROGRAM_ID), fetchAllPositions(conn, PROGRAM_ID)]);
	const stats = callerStats(ms, ps);
	const a = stats.find((c) => c.handle === CALLER);
	assert(a && a.calls === 1 && a.staked === 20, `stats ${JSON.stringify(a && { calls: a.calls, staked: a.staked })}`);
	const expectedNet = callMkt!.outcome === 'yes' ? 15 : callMkt!.outcome === 'no' ? -20 : 0;
	assert(Math.abs(a.net - expectedNet) < 1e-6, `net ${a.net}, expected ${expectedNet}`);
	const p = stats.find((c) => c.handle === POSTER);
	assert(p && p.calls === 1 && p.staked === 0, 'faded poster not counted correctly');
	return `@${CALLER}: staked 20, net ${a.net}; @${POSTER}: 1 call, no stake`;
});
await check('caller pages load', async () => {
	for (const h of [CALLER, POSTER]) {
		const r = await fetch(`${APP}/callers/${h}`);
		assert(r.status === 200, `HTTP ${r.status}`);
	}
});

console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `:\n  - ${failures.join('\n  - ')}` : ''}`);
process.exit(failures.length ? 1 : 0);
