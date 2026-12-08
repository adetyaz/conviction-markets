<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PublicKey } from '@solana/web3.js';
	import { connection, PROGRAM_ID } from '../../lib/solana';
	import { fetchMarkets, type MarketAccount } from '../../lib/program';
	import { friendlyError } from '../../lib/errors';
	import { hideTestMarkets, amount, marketStatus, pool, type MarketStatus } from '../../lib/format';
	import { clock } from '../../lib/clock.svelte';
	import PageHero from '../../lib/components/PageHero.svelte';
	import MarketCard from '../../lib/components/MarketCard.svelte';
	import Notice from '../../lib/components/Notice.svelte';
	import Icon from '../../lib/components/Icon.svelte';

	type Filter = 'all' | 'open' | 'closed' | 'settled';
	type Sort = 'newest' | 'pool' | 'closing';

	let markets = $state<MarketAccount[] | null>(null);
	let errorMsg = $state('');
	let filter = $state<Filter>('all');
	let sort = $state<Sort>('newest');

	async function load() {
		errorMsg = '';
		markets = null;
		if (!PROGRAM_ID) {
			errorMsg = 'PUBLIC_PROGRAM_ID is not set in .env, so there is no program to read markets from.';
			return;
		}
		try {
			markets = hideTestMarkets(await fetchMarkets(connection(), PROGRAM_ID));
		} catch (e) {
			errorMsg = friendlyError(e);
		}
	}
	onMount(load);

	const statusOf = (m: MarketAccount): MarketStatus => marketStatus(m, clock.now);
	const inFilter = (m: MarketAccount, f: Filter) => {
		const s = statusOf(m);
		return f === 'all' || (f === 'settled' ? s === 'yes' || s === 'no' || s === 'void' : s === f);
	};

	const FILTERS: { id: Filter; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'open', label: 'Open' },
		{ id: 'closed', label: 'Awaiting settlement' },
		{ id: 'settled', label: 'Settled' }
	];

	const counts = $derived(
		Object.fromEntries(FILTERS.map((f) => [f.id, markets?.filter((m) => inFilter(m, f.id)).length ?? 0])) as Record<Filter, number>
	);

	const shown = $derived.by(() => {
		if (!markets) return [];
		const list = markets.filter((m) => inFilter(m, filter));
		if (sort === 'pool') return list.sort((a, b) => pool(b) - pool(a));
		if (sort === 'closing') return list.sort((a, b) => Number(a.expiryTs - b.expiryTs));
		return list; // already newest first
	});

	const stats = $derived.by(() => {
		const list = markets ?? [];
		const yes = list.filter((m) => m.outcome === 'yes').length;
		const no = list.filter((m) => m.outcome === 'no').length;
		return {
			open: counts.open,
			pooled: list.reduce((sum, m) => sum + pool(m), 0),
			settled: yes + no,
			hitRate: yes + no ? Math.round((yes / (yes + no)) * 100) : null
		};
	});

	// ---------- Open by address (fallback when the list can't load) ----------
	let addr = $state('');
	let addrError = $state('');
	function openAddress(e: SubmitEvent) {
		e.preventDefault();
		try {
			new PublicKey(addr.trim());
			goto(`/markets/${addr.trim()}`);
		} catch {
			addrError = 'Paste a Solana address: 32 to 44 letters and numbers, no spaces.';
		}
	}
</script>

<svelte:head><title>All markets · PutUp</title></svelte:head>

<PageHero kicker="Every call, on-chain">
	{#snippet title()}All<br />markets{/snippet}
</PageHero>

<section class="wrap stats-wrap" aria-label="Market totals">
	<div class="stats texture-dark on-dark">
		<h2 class="display display-sm">By the<br />numbers</h2>
		<div class="tiles">
			<div class="tile white">
				<p class="display v num">{markets ? stats.open : '–'}</p>
				<p class="k">Open now</p>
			</div>
			<div class="tile yellow">
				<p class="display v num">{markets ? amount(stats.pooled) : '–'}</p>
				<p class="k">tUSDC in pools</p>
			</div>
			<div class="tile white">
				<p class="display v num">{markets && stats.hitRate !== null ? `${stats.hitRate}%` : '–'}</p>
				<p class="k">Of settled calls came true{markets && stats.settled ? ` (${stats.settled})` : ''}</p>
			</div>
		</div>
	</div>
</section>

<section class="section list-section" aria-labelledby="list-title">
	<div class="wrap">
		<h2 id="list-title" class="visually-hidden">Markets</h2>

		<div class="toolbar">
			<div class="filters" role="group" aria-label="Filter by status">
				{#each FILTERS as f (f.id)}
					<button class="filter" aria-pressed={filter === f.id} onclick={() => (filter = f.id)}>
						{f.label} <span class="count num">{markets ? counts[f.id] : '–'}</span>
					</button>
				{/each}
			</div>
			<label class="sort">
				<span class="label">Sort</span>
				<select class="input" bind:value={sort}>
					<option value="newest">Newest</option>
					<option value="pool">Biggest pool</option>
					<option value="closing">Closing soonest</option>
				</select>
			</label>
		</div>

		{#if errorMsg}
			<div class="fallback">
				<Notice title="Unable to load markets">
					{errorMsg}
					{#snippet actions()}
						<button class="btn btn-ink btn-sm" onclick={load}><Icon name="refresh" size={16} /> Try again</button>
					{/snippet}
				</Notice>
				<form class="card by-address" onsubmit={openAddress}>
					<p class="label">Have a market link?</p>
					<p class="hint">Individual markets still load even when the list can't. Paste the market's address to open it.</p>
					<div class="addr-row">
						<label for="addr" class="visually-hidden">Market address</label>
						<input
							id="addr"
							class="input"
							bind:value={addr}
							oninput={() => (addrError = '')}
							placeholder="7xKX…k9Qm"
							aria-invalid={!!addrError}
							aria-describedby={addrError ? 'addr-error' : undefined}
							autocomplete="off"
							spellcheck="false"
						/>
						<button class="btn btn-ink" disabled={!addr.trim()}>Open market</button>
					</div>
					{#if addrError}<p id="addr-error" class="field-error">{addrError}</p>{/if}
				</form>
			</div>
		{:else if markets === null}
			<div class="grid" aria-busy="true" aria-label="Loading markets">
				{#each [0, 1, 2, 3, 4, 5] as i (i)}<div class="skeleton sk"></div>{/each}
			</div>
		{:else if markets.length === 0}
			<div class="empty card">
				<p class="display display-sm">No markets yet</p>
				<p class="muted">Make a call or fade one, and stake on it. It takes one wallet signature.</p>
				<a class="btn btn-ink" href="/#start">Make a call <Icon name="arrow-right" size={18} /></a>
			</div>
		{:else if shown.length === 0}
			<div class="empty card">
				<p class="display display-sm">Nothing {FILTERS.find((f) => f.id === filter)?.label.toLowerCase()} yet</p>
				<p class="muted">No market is in this state right now.</p>
				<button class="btn btn-outline" onclick={() => (filter = 'all')}>Show all {markets.length} markets</button>
			</div>
		{:else}
			<div class="grid">
				{#each shown as m (m.address.toBase58())}<MarketCard market={m} />{/each}
			</div>
		{/if}
	</div>
</section>

<style>
	.stats-wrap {
		margin-top: calc(var(--s8) * -1 + var(--s6));
		position: relative;
	}
	.stats {
		display: grid;
		gap: var(--s6);
		padding: var(--s6);
		border-radius: var(--r-xl);
		color: var(--cream);
		box-shadow: var(--shadow-lift);
	}
	@media (min-width: 900px) {
		.stats {
			grid-template-columns: auto 1fr;
			align-items: center;
			padding: var(--s7);
		}
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: var(--s4);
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

	.list-section {
		padding-top: var(--s7);
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s4);
		margin-bottom: var(--s6);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.filter {
		display: inline-flex;
		align-items: center;
		gap: var(--s2);
		min-height: 44px;
		padding: 0 var(--s4);
		border: 2px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 16px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		cursor: pointer;
		transition-property: background-color, border-color, color;
		transition-duration: 150ms;
		transition-timing-function: var(--ease);
	}
	.filter:hover {
		border-color: var(--ink);
	}
	.filter[aria-pressed='true'] {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--cream);
	}
	.count {
		min-width: 24px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--cream-2);
		color: var(--ink);
		font-size: 14px;
		text-align: center;
	}
	.sort {
		display: flex;
		align-items: center;
		gap: var(--s3);
	}
	.sort select {
		width: auto;
		min-height: 44px;
		padding-block: 0;
		cursor: pointer;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: var(--s5);
	}
	.sk {
		height: 270px;
		border-radius: var(--r-lg);
	}
	.empty {
		display: grid;
		gap: var(--s3);
		justify-items: start;
		padding: var(--s7);
		border-radius: var(--r-xl);
	}
	.fallback {
		display: grid;
		gap: var(--s5);
		max-width: 720px;
	}
	.by-address {
		display: grid;
		gap: var(--s2);
	}
	.addr-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s3);
		margin-top: var(--s2);
	}
	.addr-row input {
		flex: 1 1 260px;
	}
	.field-error {
		color: var(--no);
		font-size: 14px;
		font-weight: 600;
	}
</style>
