<script lang="ts">
	import { page } from '$app/state';
	import ErrorState from '../lib/components/ErrorState.svelte';
	import Icon from '../lib/components/Icon.svelte';

	const status = $derived(page.status);
	const kind = $derived(page.error?.kind);

	const copy = $derived.by(() => {
		if (status === 404 && kind === 'market')
			return { title: 'Market not found', body: page.error?.message ?? 'No market at this address.' };
		if (status === 404 && kind === 'caller')
			return { title: 'Not a caller handle', body: page.error?.message ?? 'Check the link and try again.' };
		if (status === 404)
			return { title: 'No call here', body: 'This page doesn’t exist. The link may be mistyped, or the page may have moved.' };
		if (status === 400) return { title: 'Bad request', body: page.error?.message ?? 'Check the link and try again.' };
		if (status === 429) return { title: 'Slow down', body: 'Too many requests in a short time. Wait a minute, then try again.' };
		if (status === 503)
			return { title: 'Service unavailable', body: 'Solana devnet or one of our data sources isn’t responding. Try again in a minute.' };
		return { title: 'Something broke', body: 'Unable to load this page. Try again, or come back in a minute. Nothing was sent from your wallet.' };
	});

	// Only show raw server messages for unexpected errors, tucked away.
	const detail = $derived(status >= 500 && page.error?.message && page.error.message !== 'Internal Error' ? page.error.message : undefined);
</script>

<svelte:head><title>{copy.title} · Conviction Markets</title></svelte:head>

<ErrorState code={String(status)} title={copy.title} {detail}>
	<p>{copy.body}</p>
	{#snippet actions()}
		{#if status >= 500 || status === 429}
			<button class="btn btn-ink" onclick={() => location.reload()}><Icon name="refresh" size={16} /> Try again</button>
			<a class="btn btn-outline" href="/">Go to the home page</a>
		{:else if kind === 'caller'}
			<a class="btn btn-ink" href="/callers">See the scoreboard</a>
			<a class="btn btn-outline" href="/markets">Browse markets</a>
		{:else}
			<a class="btn btn-ink" href="/markets">Browse markets</a>
			<a class="btn btn-outline" href="/#paste">Paste a call</a>
		{/if}
	{/snippet}
</ErrorState>
