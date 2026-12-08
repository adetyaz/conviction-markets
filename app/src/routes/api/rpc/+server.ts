import { RPC_URL } from '../../../lib/server/rpc';
import type { RequestHandler } from './$types';

/** Used only when the main provider can't be reached at all (DNS, outage), so the app keeps working. */
const FALLBACK_URL = 'https://api.devnet.solana.com';

/** One try at a provider; network failures come back as null and are logged with their cause. */
const forward = (url: string, body: string) =>
	fetch(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		signal: AbortSignal.timeout(15_000)
	}).catch((e) => {
		console.error(`rpc relay: ${new URL(url).host} unreachable:`, (e as Error).cause ?? e);
		return null;
	});

/**
 * Relays the browser's JSON-RPC calls to the RPC provider. OrbitFlare answers CORS
 * preflights with 400, so browsers can't call it directly; same-origin calls need no preflight.
 * Retries twice on network failures, then tries public devnet, then answers 502 instead of crashing.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = await request.text();
	let res = await forward(RPC_URL, body);
	for (let i = 0; !res && i < 2; i++) {
		await new Promise((r) => setTimeout(r, 400 * (i + 1)));
		res = await forward(RPC_URL, body);
	}
	if (!res && RPC_URL !== FALLBACK_URL) res = await forward(FALLBACK_URL, body);
	if (!res) return new Response('Unable to reach Solana devnet RPC', { status: 502 });
	return new Response(res.body, {
		status: res.status,
		headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' }
	});
};
