import { json, error } from '@sveltejs/kit';
import { getAllSpotsUsd, SUPPORTED } from '../../../lib/server/markets';
import type { RequestHandler } from './$types';

/** Live prices for the "Make a call" form. */
export const GET: RequestHandler = async () => {
	try {
		const prices = await getAllSpotsUsd();
		const assets = Object.entries(SUPPORTED).map(([symbol, a]) => ({ symbol, name: a.name, price: prices[symbol] ?? null }));
		return json({ assets });
	} catch (e) {
		error(502, (e as Error).message);
	}
};
