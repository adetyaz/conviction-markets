import { PUBLIC_RPC_URL } from '$app/env/public';
import type { LayoutServerLoad } from './$types';

type Rpc = { ok: true; slot: number } | { ok: false; error: string };

/** Pings the Solana RPC (OrbitFlare) so the footer can show whether it's reachable. */
export const load: LayoutServerLoad = async ({ fetch }): Promise<{ rpc: Rpc }> => {
	const url = PUBLIC_RPC_URL;
	if (!url) return { rpc: { ok: false, error: 'PUBLIC_RPC_URL not set' } };
	try {
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot' }),
			signal: AbortSignal.timeout(4000)
		});
		const data = await res.json();
		return data.result != null
			? { rpc: { ok: true, slot: data.result } }
			: { rpc: { ok: false, error: data.error?.message ?? `HTTP ${res.status}` } };
	} catch (e) {
		return { rpc: { ok: false, error: (e as Error).message } };
	}
};
