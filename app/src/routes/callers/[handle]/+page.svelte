<script lang="ts">
	import { connection, PROGRAM_ID } from '../../../lib/solana';
	import { fetchMarkets } from '../../../lib/program';
	import { friendlyError } from '../../../lib/errors';
	import { amount, callerHandle } from '../../../lib/format';
	import { statsFor, type CallerStats } from '../../../lib/callers';
	import PageHero from '../../../lib/components/PageHero.svelte';
	import MarketCard from '../../../lib/components/MarketCard.svelte';
	import Notice from '../../../lib/components/Notice.svelte';
	import Icon from '../../../lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let stats = $state<CallerStats | null>(null);
	let errorMsg = $state('');

	async function load(handle: string) {
		errorMsg = '';
		stats = null;
		if (!PROGRAM_ID) {
			errorMsg = 'PUBLIC_PROGRAM_ID is not set in .env.';
			return;
		}
		try {
			const all = await fetchMarkets(connection(), PROGRAM_ID);
			const mine = all.filter((m) => callerHandle(m.sourceUrl)?.toLowerCase() === handle.toLowerCase());
			stats = statsFor(handle, mine);
		} catch (e) {
			errorMsg = friendlyError(e);
		}
	}

	$effect(() => {
		load(data.handle);
	});
</script>

<svelte:head><title>@{data.handle} · PutUp</title></svelte:head>

<PageHero size="lg">
	{#snippet kicker()}
		<a class="crumb" href="/callers">Callers</a> <span aria-hidden="true">/</span> Profile
	{/snippet}
	{#snippet title()}@{data.handle}{/snippet}
	<a class="x-link" href="https://x.com/{data.handle}" target="_blank" rel="noreferrer">
		View @{data.handle} on X <Icon name="arrow-up-right" size={16} />
	</a>
</PageHero>

<section class="section wrap content">
	{#if errorMsg}
		<Notice title="Unable to load this caller">
			{errorMsg}
			{#snippet actions()}
				<button class="btn btn-ink btn-sm" onclick={() => load(data.handle)}><Icon name="refresh" size={16} /> Try again</button>
			{/snippet}
		</Notice>
	{:else if stats === null}
		<div class="skeleton sk-sum"></div>
	{:else if stats.calls === 0}
		<div class="card empty">
			<p class="display display-sm">No markets from @{data.handle} yet</p>
			<p class="muted">Fade one of their posts with its x.com link, or have them make a call with this handle, and it will count here.</p>
			<a class="btn btn-ink" href="/#start">Make a call <Icon name="arrow-right" size={18} /></a>
		</div>
	{:else}
		<div class="summary texture-dark on-dark">
			<div class="tile yellow">
				<p class="display v num">{stats.hitRate === null ? '—' : `${Math.round(stats.hitRate * 100)}%`}</p>
				<p class="k">{stats.hitRate === null ? 'Hit rate: nothing settled yet' : `Hit rate: ${stats.hits} of ${stats.hits + stats.misses} came true`}</p>
			</div>
			<div class="tile white">
				<p class="display v num">{stats.calls}</p>
				<p class="k">{stats.calls === 1 ? 'Market' : 'Markets'}, {stats.open} open</p>
			</div>
			<div class="tile white">
				<p class="display v num">{amount(stats.pooled)}</p>
				<p class="k">tUSDC bet on their calls</p>
			</div>
		</div>

		<h2 class="display display-sm">Their calls</h2>
		<div class="grid">
			{#each stats.markets as m (m.address.toBase58())}<MarketCard market={m} />{/each}
		</div>
	{/if}
</section>

<style>
	.crumb {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.x-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		width: fit-content;
		color: var(--ink);
		font-weight: 600;
		text-underline-offset: 3px;
	}
	.content {
		display: grid;
		gap: var(--s6);
	}
	.summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: var(--s4);
		padding: var(--s5);
		border-radius: var(--r-xl);
	}
	.tile {
		display: grid;
		gap: var(--s2);
		padding: var(--s5);
		border-radius: var(--r-lg);
		color: var(--ink);
	}
	.tile.white {
		background: #fffaf0;
	}
	.tile.yellow {
		background: var(--yellow);
	}
	.v {
		font-size: clamp(44px, 5vw, 64px);
		line-height: 1;
	}
	.k {
		font-size: 14px;
		font-weight: 600;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: var(--s5);
	}
	.empty {
		display: grid;
		gap: var(--s3);
		justify-items: start;
		max-width: 640px;
		padding: var(--s7);
		border-radius: var(--r-xl);
	}
	.sk-sum {
		height: 180px;
		border-radius: var(--r-xl);
	}
</style>
