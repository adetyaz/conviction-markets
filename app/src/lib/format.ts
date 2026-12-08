import { fromPriceUnits, fromUsdcUnits, type MarketAccount } from './program';

export const usd = (n: number) =>
	'$' + n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 8 : 2 });

/** Test-USDC amount, no currency sign. */
export const amount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export const dateTime = (unixSeconds: number | bigint) =>
	new Date(Number(unixSeconds) * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export const shortDate = (unixSeconds: number | bigint) =>
	new Date(Number(unixSeconds) * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** "4d 3h", "2h 15m" or "4m 09s". */
export function countdown(seconds: number) {
	const s = Math.max(0, Math.floor(seconds));
	const d = Math.floor(s / 86400);
	const h = Math.floor((s % 86400) / 3600);
	const m = Math.floor((s % 3600) / 60);
	if (d) return `${d}d ${h}h`;
	if (h) return `${h}h ${m}m`;
	return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

export type MarketStatus = 'open' | 'closed' | 'yes' | 'no' | 'void';

export function marketStatus(m: MarketAccount, nowSeconds: number): MarketStatus {
	if (m.outcome !== 'unresolved') return m.outcome;
	return nowSeconds < Number(m.expiryTs) ? 'open' : 'closed';
}

export const STATUS_LABEL: Record<MarketStatus, string> = {
	open: 'Open',
	closed: 'Awaiting settlement',
	yes: 'Call was right',
	no: 'Call was wrong',
	void: 'Refunded'
};

/** "at or above $300" */
export function condition(m: Pick<MarketAccount, 'direction' | 'thresholdPrice'>) {
	return `${m.direction === 'up' ? 'at or above' : 'at or below'} ${usd(fromPriceUnits(m.thresholdPrice))}`;
}

export const target = (m: Pick<MarketAccount, 'thresholdPrice'>) => usd(fromPriceUnits(m.thresholdPrice));

export const pool = (m: Pick<MarketAccount, 'yesPool' | 'noPool'>) => fromUsdcUnits(m.yesPool + m.noPool);

const NOT_HANDLES = new Set(['i', 'home', 'search', 'intent', 'share', 'explore', 'hashtag']);

/** The X handle from a post link like https://x.com/handle/status/123, or null. */
export function callerHandle(url: string): string | null {
	const m = url.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
	if (!m || NOT_HANDLES.has(m[1].toLowerCase())) return null;
	return m[1];
}

export const isHandle = (h: string) => /^[A-Za-z0-9_]{1,15}$/.test(h);

/** Made-up handles of the devnet test users (Ada, Tunde). They are not real X accounts. */
const TEST_HANDLES = new Set(['ada_cm', 'tunde_cm']);

/**
 * Markets made by tests: the automated test (scripts/e2e.ts) uses handles starting "e2e_", the browser test uses TEST_HANDLES.
 * Their X links lead nowhere, so lists hide them; direct links still work.
 */
export const isTestMarket = (m: Pick<MarketAccount, 'sourceUrl'>) => {
	const h = (callerHandle(m.sourceUrl) ?? '').toLowerCase();
	return h.startsWith('e2e_') || TEST_HANDLES.has(h);
};
/** Add ?test to a list page's URL to show them (used by the browser test). */
export const hideTestMarkets = <T extends Pick<MarketAccount, 'sourceUrl'>>(list: T[]) =>
	typeof location !== 'undefined' && new URLSearchParams(location.search).has('test') ? list : list.filter((m) => !isTestMarket(m));
