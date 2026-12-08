<script lang="ts">
	import { onMount } from 'svelte';
	import { connection, PROGRAM_ID } from '../../lib/solana';
	import { fetchAllPositions, fetchMarkets } from '../../lib/program';
	import { friendlyError } from '../../lib/errors';
	import { hideTestMarkets, amount } from '../../lib/format';
	import { callerStats, rankCallers, type CallerStats } from '../../lib/callers';
	import PageHero from '../../lib/components/PageHero.svelte';
	import Notice from '../../lib/components/Notice.svelte';
	import Icon from '../../lib/components/Icon.svelte';

	let callers = $state<CallerStats[] | null>(null);
	let errorMsg = $state('');

	async function load() {
		errorMsg = '';
		callers = null;
		if (!PROGRAM_ID) {
			errorMsg = 'PUBLIC_PROGRAM_ID is not set in .env, so there are no markets to rank.';
			return;
		}
		try {
			const [markets, positions] = await Promise.all([fetchMarkets(connection(), PROGRAM_ID), fetchAllPositions(connection(), PROGRAM_ID)]);
			callers = rankCallers(callerStats(hideTestMarkets(markets), positions));
		} catch (e) {
			errorMsg = friendlyError(e);
		}
	}
	onMount(load);
</script>

<svelte:head><title>Callers · PutUp</title></svelte:head>

<PageHero kicker="Who's actually right">
	{#snippet title()}Caller<br />scoreboard{/snippet}
	<p class="lede intro">
		Ranked by money won on their own calls, then by how often they’re right. Calls they made here count, and so do posts of theirs that someone faded.
	</p>
</PageHero>

<section class="section wrap">
	{#if errorMsg}
		<Notice title="Unable to load the scoreboard">
			{errorMsg}
			{#snippet actions()}
				<button class="btn btn-ink btn-sm" onclick={load}><Icon name="refresh" size={16} /> Try again</button>
			{/snippet}
		</Notice>
	{:else if callers === null}
		<div class="list" aria-busy="true" aria-label="Loading callers">
			{#each [0, 1, 2, 3] as i (i)}<div class="skeleton sk"></div>{/each}
		</div>
	{:else if callers.length === 0}
		<div class="card empty">
			<p class="display display-sm">No callers on the board yet</p>
			<p class="muted">Callers appear once someone makes a call with their X handle, or fades a post with its x.com link.</p>
			<a class="btn btn-ink" href="/#start">Make a call <Icon name="arrow-right" size={18} /></a>
		</div>
	{:else}
		<ol class="list">
			{#each callers as c, i (c.handle)}
				<li>
					<a class="row" class:top={i === 0} href="/callers/{c.handle}">
						<span class="rank display num" aria-label="Rank {i + 1}">{String(i + 1).padStart(2, '0')}</span>
						<span class="who">
							<span class="handle">@{c.handle}</span>
							<span class="hint num">{c.calls} {c.calls === 1 ? 'call' : 'calls'} · {c.open} open · {amount(c.pooled)} tUSDC bet{#if c.staked} · staked {amount(c.staked)}{/if}</span>
						</span>
						<span class="rate">
							<span class="display num">{c.hitRate === null ? '—' : `${Math.round(c.hitRate * 100)}%`}</span>
							<span class="hint num">{c.hitRate === null ? 'Nothing settled yet' : `${c.hits} of ${c.hits + c.misses} came true`}</span>
							{#if c.staked}<span class="hint num money" class:up={c.net > 0} class:down={c.net < 0}>{c.net > 0 ? `won ${amount(c.net)} tUSDC` : c.net < 0 ? `lost ${amount(-c.net)} tUSDC` : 'even so far'}</span>{/if}
						</span>
						<span class="arrow-circle" aria-hidden="true"><Icon name="arrow-right" size={18} /></span>
					</a>
				</li>
			{/each}
		</ol>
	{/if}
</section>

<style>
	.money.up {
		color: var(--yes);
		font-weight: 700;
	}
	.money.down {
		color: var(--no);
		font-weight: 700;
	}
	.intro {
		color: var(--ink);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--s3);
	}
	.row {
		display: grid;
		grid-template-columns: auto 1fr auto auto;
		align-items: center;
		gap: var(--s5);
		padding: var(--s5);
		border-radius: var(--r-lg);
		background: #fffaf0;
		box-shadow: var(--shadow);
		text-decoration: none;
		transition: box-shadow 200ms var(--ease);
	}
	.row:hover {
		box-shadow: var(--shadow-lift);
	}
	.row.top {
		background: var(--ink);
		color: var(--cream);
	}
	.row.top .hint {
		color: rgb(255 243 214 / 0.75);
	}
	@media (max-width: 640px) {
		.row {
			grid-template-columns: auto 1fr auto;
		}
		.arrow-circle {
			display: none;
		}
	}
	.rank {
		font-size: 36px;
		color: var(--orange);
		min-width: 2ch;
	}
	.who,
	.rate {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.handle {
		font-weight: 700;
		font-size: 18px;
		overflow-wrap: anywhere;
	}
	.rate {
		text-align: end;
	}
	.rate .display {
		font-size: 40px;
		line-height: 1;
	}
	.sk {
		height: 96px;
		border-radius: var(--r-lg);
	}
	.empty {
		display: grid;
		gap: var(--s3);
		justify-items: start;
		max-width: 640px;
		padding: var(--s7);
		border-radius: var(--r-xl);
	}
</style>
