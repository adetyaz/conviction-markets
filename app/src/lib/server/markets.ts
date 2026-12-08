import { fetchRetry } from './net';
import { CG_API_KEY, CG_PRO } from '$app/env/private';
import type { Call, MarketParams } from '../schema';

/** Majors only for the Perps & PM MVP. Settle-able with reliable price feeds. */
export const SUPPORTED: Record<string, { coingeckoId: string; name: string }> = {
	SOL: { coingeckoId: 'solana', name: 'Solana' },
	BTC: { coingeckoId: 'bitcoin', name: 'Bitcoin' },
	ETH: { coingeckoId: 'ethereum', name: 'Ethereum' },
	JUP: { coingeckoId: 'jupiter-exchange-solana', name: 'Jupiter' },
	BONK: { coingeckoId: 'bonk', name: 'Bonk' },
	WIF: { coingeckoId: 'dogwifcoin', name: 'dogwifhat' }
};

const DEFAULT_DAYS = 7;
const DAY = 86_400;

async function coingecko<T>(path: string): Promise<T> {
	const base = CG_PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
	const header = CG_PRO ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
	const res = await fetchRetry(`${base}${path}`, {
		headers: CG_API_KEY ? { [header]: CG_API_KEY } : {},
		timeoutMs: 15_000
	}).catch(() => {
		throw new Error('Unable to reach CoinGecko for the current price. Try again in a few seconds.');
	});
	if (res.status === 429) throw new Error('CoinGecko rate limit hit. Wait a minute and try again.');
	if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
	return res.json() as Promise<T>;
}

function coingeckoId(symbol: string) {
	const asset = SUPPORTED[symbol];
	if (!asset) throw new Error(`Unsupported asset: ${symbol}`);
	return asset.coingeckoId;
}

export async function getSpotUsd(symbol: string): Promise<number> {
	const id = coingeckoId(symbol);
	const data = await coingecko<Record<string, { usd: number }>>(`/simple/price?ids=${id}&vs_currencies=usd`);
	return data[id].usd;
}

/**
 * Price closest to `ts` (unix seconds). Within 15 minutes of now it uses the live price;
 * otherwise CoinGecko's history around that time.
 */
export async function getPriceAtUsd(symbol: string, ts: number): Promise<number> {
	if (Math.abs(Date.now() / 1000 - ts) < 15 * 60) return getSpotUsd(symbol);
	const id = coingeckoId(symbol);
	const data = await coingecko<{ prices: [number, number][] }>(
		`/coins/${id}/market_chart/range?vs_currency=usd&from=${ts - 3600}&to=${ts + 3600}`
	);
	if (!data.prices?.length) throw new Error('No price history around expiry');
	const target = ts * 1000;
	return data.prices.reduce((best, p) =>
		Math.abs(p[0] - target) < Math.abs(best[0] - target) ? p : best
	)[1];
}

const fmt = (n: number) =>
	n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 8 : 2 });

/**
 * Turn an extracted call into create_market params.
 * Returns { market: null, reason } when no fair market can be made.
 */
export async function toMarketParams(
	call: Call,
	sourceUrl: string,
	nowTs = Math.floor(Date.now() / 1000)
): Promise<{ market: MarketParams | null; reason: string | null }> {
	const symbol = call.asset_symbol.toUpperCase().replace(/^\$/, '');
	if (!SUPPORTED[symbol]) {
		return { market: null, reason: `${symbol} isn't supported yet.` };
	}

	const defaults: string[] = [];
	const spot = await getSpotUsd(symbol);

	let threshold: number;
	if (call.target_price) {
		threshold = call.target_price;
	} else if (call.target_pct != null) {
		threshold = spot * (1 + call.target_pct / 100);
	} else {
		threshold = spot;
		defaults.push('target: today’s price');
	}

	if (call.direction === 'up' && threshold < spot) {
		return { market: null, reason: `The $${fmt(threshold)} target is already below today’s price, so the call is already true.` };
	}
	if (call.direction === 'down' && threshold > spot) {
		return { market: null, reason: `The $${fmt(threshold)} target is already above today’s price, so the call is already true.` };
	}

	const days = call.timeframe_days ?? DEFAULT_DAYS;
	if (!call.timeframe_days) defaults.push(`close date: ${DEFAULT_DAYS} days from now`);
	const expiry = nowTs + days * DAY;
	const cmp = call.direction === 'up' ? 'at or above' : 'at or below';
	const date = new Date(expiry * 1000).toISOString().slice(0, 10);

	return {
		market: {
			asset_symbol: symbol,
			direction: call.direction,
			threshold_price_usd: Number(threshold.toFixed(8)),
			spot_price_usd: spot,
			expiry_ts: expiry,
			source_url: sourceUrl.slice(0, 200),
			question: `Will ${symbol} be ${cmp} $${fmt(threshold)} on ${date}?`,
			defaults_used: defaults
		},
		reason: null
	};
}

let spotCache: { at: number; prices: Record<string, number> } | null = null;

/** Live USD price of every supported asset in one CoinGecko call, cached for 30 s. */
export async function getAllSpotsUsd(): Promise<Record<string, number>> {
	if (spotCache && Date.now() - spotCache.at < 30_000) return spotCache.prices;
	const ids = Object.values(SUPPORTED).map((a) => a.coingeckoId).join(',');
	const data = await coingecko<Record<string, { usd: number }>>(`/simple/price?ids=${ids}&vs_currencies=usd`);
	const prices = Object.fromEntries(
		Object.entries(SUPPORTED).map(([sym, a]) => [sym, data[a.coingeckoId]?.usd]).filter(([, p]) => p != null)
	);
	spotCache = { at: Date.now(), prices };
	return prices;
}
