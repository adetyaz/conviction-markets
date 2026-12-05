<script lang="ts">
	import { marketQuestion, yesOdds, type MarketAccount } from '../program';
	import { amount, callerHandle, marketStatus, pool, target } from '../format';
	import { clock } from '../clock.svelte';
	import OddsBar from './OddsBar.svelte';
	import StatusChip from './StatusChip.svelte';
	import Icon from './Icon.svelte';

	let { market }: { market: MarketAccount } = $props();

	const status = $derived(marketStatus(market, clock.now));
	const handle = $derived(callerHandle(market.sourceUrl));
</script>

<a class="market-card" href="/markets/{market.address.toBase58()}">
	<div class="top">
		<p class="headline">
			<span class="display asset">{market.assetSymbol}</span>
			<span class="display price num">{market.direction === 'up' ? '▲' : '▼'} {target(market)}</span>
		</p>
		<StatusChip {status} secondsLeft={Number(market.expiryTs) - clock.now} />
	</div>

	<p class="question">{marketQuestion(market)}</p>

	<OddsBar yes={yesOdds(market)} />

	<div class="foot">
		<span class="meta">
			<span class="num">{amount(pool(market))} tUSDC pool</span>
			{#if handle}<span>· @{handle}</span>{/if}
		</span>
		<span class="arrow-circle" aria-hidden="true"><Icon name="arrow-right" size={18} /></span>
	</div>
</a>

<style>
	.market-card {
		display: grid;
		gap: var(--s4);
		align-content: start;
		padding: var(--s5);
		border-radius: var(--r-lg);
		background: #fffaf0;
		box-shadow: var(--shadow);
		color: var(--ink);
		text-decoration: none;
		transition-property: box-shadow, translate;
		transition-duration: 200ms;
		transition-timing-function: var(--ease);
	}
	.market-card:hover {
		box-shadow: var(--shadow-lift);
		translate: 0 -2px;
	}
	.market-card:hover .arrow-circle {
		background: var(--orange);
		border-color: var(--orange);
		color: var(--cream);
	}
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--s3);
		flex-wrap: wrap;
	}
	.headline {
		display: flex;
		align-items: baseline;
		gap: var(--s2);
		flex-wrap: wrap;
	}
	.asset {
		font-size: 36px;
		line-height: 1;
	}
	.price {
		font-size: 22px;
		line-height: 1;
		color: var(--orange);
	}
	.question {
		font-weight: 600;
		font-size: 16px;
		line-height: 1.4;
		text-wrap: pretty;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s3);
		margin-top: var(--s1);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		font-size: 14px;
		color: var(--ink-soft);
		min-width: 0;
	}
	.arrow-circle {
		width: 40px;
		height: 40px;
	}
</style>
