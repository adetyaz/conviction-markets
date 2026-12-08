/** fetch that retries network failures (not HTTP errors) up to twice before throwing. */
export async function fetchRetry(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
	const { timeoutMs = 20_000, ...rest } = init;
	for (let attempt = 0; ; attempt++) {
		try {
			return await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
		} catch (e) {
			console.error(`fetch ${new URL(url).host} failed (attempt ${attempt + 1}):`, (e as Error).cause ?? e);
			if (attempt >= 2) throw e;
			await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
		}
	}
}
