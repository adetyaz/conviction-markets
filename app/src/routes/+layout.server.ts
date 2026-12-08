import { RPC_URL } from '../lib/server/rpc';
import { fetchRetry } from '../lib/server/net';
import type { LayoutServerLoad } from './$types';

type Rpc = { ok: true; slot: number } | { ok: false; error: string };

/** Pings the Solana RPC (OrbitFlare) so the footer can show whether it's reachable. Retries on network failures. */
export const load: LayoutServerLoad = async (): Promise<{ rpc: Rpc }> => {
	try {
		const res = await fetchRetry(RPC_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot' }),
			timeoutMs: 5000
		});
		const data = await res.json();
		return data.result != null
			? { rpc: { ok: true, slot: data.result } }
			: { rpc: { ok: false, error: data.error?.message ?? `HTTP ${res.status}` } };
	} catch (e) {
		return { rpc: { ok: false, error: (e as Error).message } };
	}
};
