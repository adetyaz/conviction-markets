import { json, error } from '@sveltejs/kit';
import { toMarketParams } from '../../../lib/server/markets';
import { isHandle } from '../../../lib/format';
import type { RequestHandler } from './$types';

/**
 * Turns a call typed into the "Make a call" form into market params, with the same
 * checks as calls read from posts (supported coin, live price, target not already hit).
 */
export const POST: RequestHandler = async ({ request }) => {
	const b = await request.json().catch(() => null);
	const symbol = String(b?.asset_symbol ?? '').toUpperCase();
	const direction = b?.direction;
	const target = Number(b?.target_price);
	const days = Number(b?.timeframe_days);
	const handle = String(b?.handle ?? '').trim().replace(/^@/, '');

	if (!symbol) error(400, 'Pick a coin');
	if (direction !== 'up' && direction !== 'down') error(400, 'Pick up or down');
	if (!(target > 0)) error(400, 'Enter a target price above zero');
	if (!Number.isInteger(days) || days < 1 || days > 365) error(400, 'Pick a close date between 1 and 365 days away');
	if (handle && !isHandle(handle)) error(400, 'That X handle isn’t valid. Use letters, numbers and _ only, up to 15 characters');

	try {
		const { market, reason } = await toMarketParams(
			{ asset_symbol: symbol, direction, target_price: target, target_pct: null, timeframe_days: days, confidence: 'high', quote: '' },
			handle ? `https://x.com/${handle}` : ''
		);
		if (!market) error(422, reason ?? 'Unable to make a market from this call');
		return json({ market });
	} catch (e) {
		if ((e as { status?: number }).status) throw e;
		error(502, (e as Error).message);
	}
};
