import { fromUsdcUnits, type MarketAccount, type PositionAccount } from './program';
import { callerHandle, pool } from './format';

export interface CallerStats {
	handle: string;
	markets: MarketAccount[];
	calls: number;
	hits: number;
	misses: number;
	/** 0–1, or null until a call has settled right or wrong. */
	hitRate: number | null;
	open: number;
	pooled: number;
	/** tUSDC the caller's own wallet staked behind their calls. */
	staked: number;
	/** Net tUSDC won or lost on settled calls they staked on. */
	net: number;
}

/**
 * Groups markets by the X handle in their source link. Markets without one are skipped.
 * With positions, also counts what the market opener staked on Back (their own call) and won or lost.
 */
export function callerStats(markets: MarketAccount[], positions: PositionAccount[] = []): CallerStats[] {
	const by = new Map<string, MarketAccount[]>();
	for (const m of markets) {
		const h = callerHandle(m.sourceUrl);
		if (!h) continue;
		const key = h.toLowerCase();
		by.set(key, [...(by.get(key) ?? []), m]);
	}
	const openerPos = new Map(positions.map((p) => [`${p.market.toBase58()}:${p.user.toBase58()}`, p]));
	return [...by.values()].map((list) => statsFor(callerHandle(list[0].sourceUrl)!, list, openerPos));
}

export function statsFor(handle: string, list: MarketAccount[], openerPos = new Map<string, PositionAccount>()): CallerStats {
	const hits = list.filter((m) => m.outcome === 'yes').length;
	const misses = list.filter((m) => m.outcome === 'no').length;
	let staked = 0;
	let net = 0;
	for (const m of list) {
		const p = openerPos.get(`${m.address.toBase58()}:${m.creator.toBase58()}`);
		if (!p || p.yesAmount === 0n) continue; // opened as a fade, not the caller's own stake
		const stake = fromUsdcUnits(p.yesAmount);
		staked += stake;
		if (m.outcome === 'yes') net += (stake * pool(m)) / fromUsdcUnits(m.yesPool) - stake;
		else if (m.outcome === 'no') net -= stake;
	}
	return {
		handle,
		markets: list,
		calls: list.length,
		hits,
		misses,
		hitRate: hits + misses ? hits / (hits + misses) : null,
		open: list.filter((m) => m.outcome === 'unresolved').length,
		pooled: list.reduce((s, m) => s + pool(m), 0),
		staked,
		net
	};
}

/** Most money won on their own calls first, then best hit rate, then most calls. */
export const rankCallers = (list: CallerStats[]) =>
	[...list].sort((a, b) => b.net - a.net || (b.hitRate ?? -1) - (a.hitRate ?? -1) || b.calls - a.calls);
