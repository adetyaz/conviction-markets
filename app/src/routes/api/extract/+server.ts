import { json, error } from '@sveltejs/kit';
import { extractCalls } from '../../../lib/server/extract';
import { toMarketParams } from '../../../lib/server/markets';
import type { Call, ExtractedCall } from '../../../lib/schema';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json().catch(() => null);
	const text: string = body?.text?.trim() ?? '';
	const url: string = body?.url?.trim() ?? '';
	if (!text) error(400, 'Paste the text of a post');
	if (text.length > 2000) error(400, 'Post is too long');

	try {
		const extraction = await extractCalls(text);
		const calls: ExtractedCall[] = await Promise.all(
			extraction.calls.map(async (call: Call) => {
				const { market, reason } = await toMarketParams(call, url);
				return { call, market, skipped_reason: reason };
			})
		);
		return json({ reason: extraction.reason, calls });
	} catch (e) {
		error(502, (e as Error).message);
	}
};
