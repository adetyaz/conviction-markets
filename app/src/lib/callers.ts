import type { MarketAccount } from './program';
import { callerHandle, pool } from './format';

export interface CallerStats {
	handle: string;
	markets: MarketAccount[];
	calls: number;
	hits: number;
	misses: number;
	/** 0–1, or null until a call has settled YES or NO. */
	hitRate: number | null;
	open: number;
	pooled: number;
}

/** Groups markets by the X handle in their source link. Markets without one are skipped. */
export function callerStats(markets: MarketAccount[]): CallerStats[] {
	const by = new Map<string, MarketAccount[]>();
	for (const m of markets) {
		const h = callerHandle(m.sourceUrl);
		if (!h) continue;
		const key = h.toLowerCase();
		by.set(key, [...(by.get(key) ?? []), m]);
	}
	return [...by.values()].map((list) => statsFor(callerHandle(list[0].sourceUrl)!, list));
}

export function statsFor(handle: string, list: MarketAccount[]): CallerStats {
	const hits = list.filter((m) => m.outcome === 'yes').length;
	const misses = list.filter((m) => m.outcome === 'no').length;
	return {
		handle,
		markets: list,
		calls: list.length,
		hits,
		misses,
		hitRate: hits + misses ? hits / (hits + misses) : null,
		open: list.filter((m) => m.outcome === 'unresolved').length,
		pooled: list.reduce((s, m) => s + pool(m), 0)
	};
}

/** Best hit rate first (callers with settled calls before those without), then most calls. */
export const rankCallers = (list: CallerStats[]) =>
	[...list].sort((a, b) => (b.hitRate ?? -1) - (a.hitRate ?? -1) || b.calls - a.calls);
