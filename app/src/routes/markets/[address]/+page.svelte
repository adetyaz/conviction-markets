<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { PublicKey } from '@solana/web3.js';
	import { wallet } from '../../../lib/wallet.svelte';
	import { connection, explorerAddress, explorerTx, PROGRAM_ID } from '../../../lib/solana';
	import {
		fetchMarket,
		fetchPosition,
		fromPriceUnits,
		fromUsdcUnits,
		marketQuestion,
		yesOdds,
		type MarketAccount,
		type PositionAccount,
		type Side
	} from '../../../lib/program';
	import { claimPayout, placeBet, settleMarket } from '../../../lib/actions';
	import { friendlyError } from '../../../lib/errors';
	import { amount, callerHandle, condition, countdown, dateTime, marketStatus, usd } from '../../../lib/format';
	import { clock } from '../../../lib/clock.svelte';
	import PageHero from '../../../lib/components/PageHero.svelte';
	import OddsBar from '../../../lib/components/OddsBar.svelte';
	import StatusChip from '../../../lib/components/StatusChip.svelte';
	import Notice from '../../../lib/components/Notice.svelte';
	import ErrorState from '../../../lib/components/ErrorState.svelte';
	import Icon from '../../../lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const address = $derived(new PublicKey(data.address));

	let market = $state<MarketAccount | null>(null);
	let position = $state<PositionAccount | null>(null);
	let loadState = $state<'loading' | 'ready' | 'missing' | 'error'>('loading');
	let loadError = $state('');

	let side = $state<Side>('yes');
	let stake = $state(10);
	let busy = $state<null | 'bet' | 'claim' | 'settle' | 'faucet'>(null);
	let actionError = $state('');
	let success = $state<{ text: string; sig?: string } | null>(
		page.url.searchParams.has('created') ? { text: 'Market created. Share this page so people can bet on it.' } : null
	);
	let copied = $state(false);

	const status = $derived(market ? marketStatus(market, clock.now) : 'open');
	const secondsLeft = $derived(market ? Number(market.expiryTs) - clock.now : 0);
	const odds = $derived(market ? yesOdds(market) : 0.5);
	const yesPool = $derived(market ? fromUsdcUnits(market.yesPool) : 0);
	const noPool = $derived(market ? fromUsdcUnits(market.noPool) : 0);
	const total = $derived(yesPool + noPool);
	const handle = $derived(market ? callerHandle(market.sourceUrl) : null);
	const finalPrice = $derived(market ? fromPriceUnits(market.finalPrice) : 0);

	const stakeNum = $derived(Number(stake) || 0);
	const balance = $derived(wallet.usdc ?? 0);
	const shortfall = $derived(!!wallet.account && wallet.usdc !== null && stakeNum > balance);

	/** Payout multiple for a side if it wins, counting the bet being placed. */
	function multiplier(s: Side) {
		const y = yesPool + (s === 'yes' ? stakeNum : 0);
		const n = noPool + (s === 'no' ? stakeNum : 0);
		const p = s === 'yes' ? y : n;
		return p ? (y + n) / p : 0;
	}

	// Your stake on each side and what it pays if that side wins (parimutuel, 0% fee).
	const mine = $derived.by(() => {
		if (!position) return null;
		const y = fromUsdcUnits(position.yesAmount);
		const n = fromUsdcUnits(position.noAmount);
		return {
			yes: y,
			no: n,
			ifYes: yesPool ? (y * total) / yesPool : 0,
			ifNo: noPool ? (n * total) / noPool : 0
		};
	});
	const payout = $derived.by(() => {
		if (!market || !mine) return 0;
		if (market.outcome === 'void') return mine.yes + mine.no;
		if (market.outcome === 'yes') return mine.ifYes;
		if (market.outcome === 'no') return mine.ifNo;
		return 0;
	});

	async function load() {
		try {
			market = await fetchMarket(connection(), address);
			loadState = market ? 'ready' : 'missing';
		} catch (e) {
			const msg = (e as Error).message;
			if (msg.includes('Not a Market account')) loadState = 'missing';
			else if (!market) {
				loadError = friendlyError(e);
				loadState = 'error';
			}
		}
	}

	async function loadPosition() {
		if (!PROGRAM_ID || !wallet.publicKey) return (position = null);
		try {
			position = await fetchPosition(connection(), PROGRAM_ID, address, wallet.publicKey);
		} catch {
			// Keep the last known position; the next refresh will retry.
		}
	}

	onMount(() => {
		load();
		// Odds move as others bet: refresh every 10s while the market is unsettled and the tab is visible.
		const t = setInterval(() => {
			if (document.visibilityState === 'visible' && market?.outcome === 'unresolved' && !busy) {
				load();
				loadPosition();
			}
		}, 10_000);
		return () => clearInterval(t);
	});

	$effect(() => {
		if (wallet.publicKey && loadState === 'ready') loadPosition();
		else if (!wallet.publicKey) position = null;
	});

	async function run(kind: NonNullable<typeof busy>, fn: () => Promise<string | void>, done: string) {
		busy = kind;
		actionError = '';
		success = null;
		try {
			const sig = await fn();
			success = { text: done, sig: sig || undefined };
			await Promise.all([load(), loadPosition()]);
		} catch (e) {
			actionError = friendlyError(e);
		} finally {
			busy = null;
		}
	}

	const bet = () =>
		run('bet', () => placeBet(market!, side, stakeNum), `Bet placed: ${amount(stakeNum)} tUSDC on ${side.toUpperCase()}.`);
	const claim = () => run('claim', () => claimPayout(market!), `Claimed ${amount(payout)} tUSDC.`);
	const settle = () => run('settle', () => settleMarket(market!), 'Market settled.');
	const faucet = () => run('faucet', async () => void (await wallet.faucet()), 'Added 100 test USDC to your wallet.');

	async function copyLink() {
		await navigator.clipboard.writeText(page.url.origin + page.url.pathname);
		copied = true;
		setTimeout(() => (copied = false), 1600);
	}
</script>

<svelte:head>
	<title>{market ? `${market.assetSymbol} ${condition(market)}` : 'Market'} · Conviction Markets</title>
</svelte:head>

{#if loadState === 'missing'}
	<ErrorState code="404" title="Market not found">
		<p>No market lives at this address on devnet. It may be on another network, or the link may be incomplete.</p>
		{#snippet actions()}
			<a class="btn btn-ink" href="/markets">See all markets</a>
			<a class="btn btn-outline" href={explorerAddress(data.address)} target="_blank" rel="noreferrer">
				Check on explorer <Icon name="arrow-up-right" size={16} />
			</a>
		{/snippet}
	</ErrorState>
{:else if loadState === 'error'}
	<ErrorState code="503" title="Unable to load this market" detail={loadError}>
		<p>We couldn’t reach Solana devnet. Your funds are safe; nothing was sent. Try again in a moment.</p>
		{#snippet actions()}
			<button class="btn btn-ink" onclick={() => ((loadState = 'loading'), load())}><Icon name="refresh" size={16} /> Try again</button>
			<a class="btn btn-outline" href="/markets">See all markets</a>
		{/snippet}
	</ErrorState>
{:else}
	<PageHero size="md">
		{#snippet kicker()}
			<a class="crumb" href="/markets">Markets</a>
			<span aria-hidden="true">/</span>
			{#if market}
				<span>{market.assetSymbol}</span>
				<StatusChip {status} {secondsLeft} />
			{/if}
		{/snippet}
		{#snippet title()}
			{#if market}{marketQuestion(market)}{:else}<span class="visually-hidden">Loading market</span><span class="skeleton sk-title" aria-hidden="true"></span>{/if}
		{/snippet}
		{#if market}
			<div class="hero-meta">
				{#if handle}
					<a class="meta-link" href="/callers/{handle}">Called by @{handle}</a>
				{/if}
				{#if market.sourceUrl}
					<a class="meta-link" href={market.sourceUrl} target="_blank" rel="noreferrer">Original post <Icon name="arrow-up-right" size={16} /></a>
				{/if}
				<button class="meta-link as-button" onclick={copyLink}>
					<Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Link copied' : 'Copy link'}
				</button>
			</div>
		{/if}
	</PageHero>

	<div class="wrap body section">
		{#if success}
			<div class="flash">
				<Notice tone="success">
					{success.text}
					{#if success.sig}<a href={explorerTx(success.sig)} target="_blank" rel="noreferrer">View transaction</a>{/if}
				</Notice>
			</div>
		{/if}

		<div class="main">
			<!-- Odds -->
			<section class="odds-card texture-dark on-dark" aria-labelledby="odds-title">
				<div class="odds-head">
					<h2 id="odds-title" class="display display-sm">Current<br />odds</h2>
					{#if market}
						<p class="pool num"><span class="display">{amount(total)}</span> tUSDC pool</p>
					{/if}
				</div>
				{#if market}
					<div class="sides">
						<div class="side-tile yes-tile">
							<p class="label">YES</p>
							<p class="display big num">{Math.round(odds * 100)}<small>%</small></p>
							<p class="sub num">{amount(yesPool)} tUSDC</p>
						</div>
						<div class="side-tile no-tile">
							<p class="label">NO</p>
							<p class="display big num">{100 - Math.round(odds * 100)}<small>%</small></p>
							<p class="sub num">{amount(noPool)} tUSDC</p>
						</div>
					</div>
					<OddsBar yes={odds} size="lg" onDark />
					<p class="small">Winners split the whole pool in proportion to their stake. No fees.</p>
				{:else}
					<div class="skeleton sk-odds"></div>
				{/if}
			</section>

			<!-- Details -->
			{#if market}
				<section class="card details" aria-labelledby="details-title">
					<h2 id="details-title" class="label">Market details</h2>
					<dl>
						<div><dt>Resolves YES if</dt><dd>{market.assetSymbol} is {condition(market)}</dd></div>
						<div><dt>Closes</dt><dd>{dateTime(market.expiryTs)}</dd></div>
						<div><dt>Created</dt><dd>{dateTime(market.createdTs)}</dd></div>
						<div><dt>Price source</dt><dd>CoinGecko price nearest the close, signed by the admin key. <a class="link" href="/how-it-works#settlement">How settlement works</a></dd></div>
						{#if market.outcome === 'yes' || market.outcome === 'no'}
							<div><dt>Final price</dt><dd class="num">{usd(finalPrice)}</dd></div>
						{/if}
						<div>
							<dt>On-chain</dt>
							<dd><a class="link" href={explorerAddress(market.address.toBase58())} target="_blank" rel="noreferrer">Market account on explorer</a></dd>
						</div>
					</dl>
				</section>
			{/if}
		</div>

		<aside class="side">
			{#if market}
				{#if status === 'open'}
					<section class="card ticket" aria-labelledby="ticket-title">
						<div class="ticket-head">
							<h2 id="ticket-title" class="display display-sm">Place a bet</h2>
							<p class="closes num">Closes in <strong>{countdown(secondsLeft)}</strong></p>
						</div>

						<fieldset class="pick">
							<legend class="field-label">Your side</legend>
							<label class="pick-opt yes" class:on={side === 'yes'}>
								<input type="radio" name="side" value="yes" bind:group={side} />
								<span class="pick-name">YES</span>
								<span class="pick-x num">pays {multiplier('yes').toFixed(2)}×</span>
							</label>
							<label class="pick-opt no" class:on={side === 'no'}>
								<input type="radio" name="side" value="no" bind:group={side} />
								<span class="pick-name">NO</span>
								<span class="pick-x num">pays {multiplier('no').toFixed(2)}×</span>
							</label>
						</fieldset>

						<div class="field">
							<label for="stake">Amount</label>
							<div class="stake">
								<input
									id="stake"
									class="input num"
									type="number"
									inputmode="decimal"
									min="1"
									step="1"
									bind:value={stake}
									aria-invalid={shortfall}
									aria-describedby="stake-hint"
								/>
								<span class="unit">tUSDC</span>
							</div>
							<div class="quick">
								{#each [10, 25, 50] as q (q)}
									<button type="button" class="quick-btn" onclick={() => (stake = q)} aria-pressed={stakeNum === q}>{q}</button>
								{/each}
								{#if wallet.account && balance > 0}
									<button type="button" class="quick-btn" onclick={() => (stake = Math.floor(balance))}>Max</button>
								{/if}
							</div>
							<p id="stake-hint" class="hint num" class:warn={shortfall}>
								{#if !wallet.account}Connect a wallet to bet. Test USDC is free.
								{:else if shortfall}You have {amount(balance)} tUSDC. Lower the amount or get 100 more.
								{:else}Balance: {amount(balance)} tUSDC{/if}
							</p>
						</div>

						{#if stakeNum > 0}
							<p class="estimate">
								If {side.toUpperCase()} wins, you get about
								<strong class="num">{amount(stakeNum * multiplier(side))} tUSDC</strong>.
								<span class="hint">The final payout moves with later bets.</span>
							</p>
						{/if}

						{#if !wallet.account}
							<button class="btn btn-ink btn-block" onclick={() => wallet.openPicker()}>
								<Icon name="wallet" size={18} /> Connect wallet to bet
							</button>
						{:else if shortfall}
							<button class="btn btn-ink btn-block" onclick={faucet} disabled={!!busy}>
								{busy === 'faucet' ? 'Sending 100 tUSDC…' : 'Get 100 test USDC'}
							</button>
						{:else}
							<button class="btn btn-block {side === 'yes' ? 'btn-yes' : 'btn-no'}" onclick={bet} disabled={!!busy || !(stakeNum > 0)}>
								{busy === 'bet' ? 'Confirm in your wallet…' : `Bet ${amount(stakeNum)} tUSDC on ${side.toUpperCase()}`}
							</button>
							{#if balance < 1}
								<button class="btn btn-outline btn-sm btn-block" onclick={faucet} disabled={!!busy}>
									{busy === 'faucet' ? 'Sending…' : 'Get 100 test USDC'}
								</button>
							{/if}
						{/if}
					</section>
				{:else if status === 'closed'}
					<section class="card ticket" aria-labelledby="settle-title">
						<h2 id="settle-title" class="display display-sm">Betting closed</h2>
						<p>
							This market closed on {dateTime(market.expiryTs)}. Settle it to lock in the {market.assetSymbol} price from CoinGecko.
							Anyone can start settlement; the admin key signs it.
						</p>
						<button class="btn btn-ink btn-block" onclick={settle} disabled={!!busy}>
							{busy === 'settle' ? 'Settling…' : 'Settle market'}
						</button>
					</section>
				{:else}
					<section class="card result {status}" aria-labelledby="result-title">
						<p class="label">Result</p>
						<h2 id="result-title" class="display result-title">
							{status === 'yes' ? 'YES won' : status === 'no' ? 'NO won' : 'Refunded'}
						</h2>
						<p>
							{#if status === 'void'}
								Nobody bet on the winning side, so every bet was refunded.
							{:else}
								{market.assetSymbol} settled at <strong class="num">{usd(finalPrice)}</strong>, {finalPrice >= fromPriceUnits(market.thresholdPrice) ? 'at or above' : 'below'} the {usd(fromPriceUnits(market.thresholdPrice))} target.
							{/if}
						</p>
					</section>
				{/if}

				{#if mine}
					<section class="card position" aria-labelledby="pos-title">
						<h2 id="pos-title" class="label">Your position</h2>
						<div class="pos-row num">
							<span class="chip chip-yes">YES {amount(mine.yes)}</span>
							<span class="chip chip-no">NO {amount(mine.no)}</span>
						</div>
						{#if market.outcome === 'unresolved'}
							<p class="hint num">
								{#if mine.yes}If YES wins: about {amount(mine.ifYes)} tUSDC.{/if}
								{#if mine.no}If NO wins: about {amount(mine.ifNo)} tUSDC.{/if}
							</p>
						{:else if position?.claimed}
							<p class="claimed"><Icon name="check" size={18} /> Claimed. The tUSDC is in your wallet.</p>
						{:else if payout > 0}
							<button class="btn btn-orange btn-block" onclick={claim} disabled={!!busy}>
								{busy === 'claim' ? 'Confirm in your wallet…' : `Claim ${market.outcome === 'void' ? 'refund of ' : ''}${amount(payout)} tUSDC`}
							</button>
						{:else}
							<p class="hint">This bet didn’t win, so there’s nothing to claim.</p>
						{/if}
					</section>
				{/if}

				{#if actionError}
					<Notice title="That didn’t go through">{actionError}</Notice>
				{/if}
			{:else}
				<div class="skeleton sk-ticket"></div>
			{/if}
		</aside>
	</div>
{/if}

<style>
	.crumb {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.sk-title {
		display: block;
		height: 1.8em;
		width: min(100%, 14ch);
		opacity: 0.4;
	}
	.hero-meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2) var(--s5);
		color: var(--ink);
	}
	.meta-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.as-button {
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}

	.body {
		display: grid;
		gap: var(--s6);
		padding-top: var(--s7);
	}
	@media (min-width: 980px) {
		.body {
			grid-template-columns: minmax(0, 1.6fr) minmax(340px, 1fr);
			align-items: start;
		}
		.side {
			position: sticky;
			top: var(--s5);
		}
	}
	.flash {
		grid-column: 1 / -1;
	}
	.main,
	.side {
		display: grid;
		gap: var(--s5);
	}

	/* Odds */
	.odds-card {
		display: grid;
		gap: var(--s5);
		padding: var(--s6);
		border-radius: var(--r-xl);
		color: var(--cream);
	}
	.odds-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--s4);
		flex-wrap: wrap;
	}
	.pool .display {
		font-size: 40px;
		line-height: 1;
		color: var(--yellow);
	}
	.sides {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--s4);
	}
	.side-tile {
		display: grid;
		gap: var(--s1);
		padding: var(--s5);
		border-radius: var(--r-lg);
		color: var(--ink);
	}
	.yes-tile {
		background: #fffaf0;
	}
	.no-tile {
		background: var(--yellow);
	}
	.big {
		font-size: clamp(56px, 7vw, 88px);
		line-height: 0.9;
	}
	.big small {
		font-size: 0.45em;
	}
	.sub {
		font-size: 14px;
		font-weight: 600;
	}
	.small {
		font-size: 14px;
		color: rgb(255 243 214 / 0.75);
	}
	.sk-odds {
		height: 220px;
		opacity: 0.12;
	}

	/* Details */
	.details {
		display: grid;
		gap: var(--s4);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.details dl {
		margin: 0;
		display: grid;
	}
	.details dl > div {
		display: grid;
		gap: var(--s1) var(--s5);
		padding-block: var(--s3);
		border-top: 1px solid var(--line);
	}
	@media (min-width: 560px) {
		.details dl > div {
			grid-template-columns: 160px 1fr;
		}
	}
	.details dt {
		font-family: var(--font-label);
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ink-soft);
	}
	.details dd {
		margin: 0;
	}

	/* Ticket */
	.ticket {
		display: grid;
		gap: var(--s5);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.ticket-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s3);
		flex-wrap: wrap;
	}
	.closes {
		font-size: 14px;
	}
	.pick {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--s3);
		margin: 0;
		padding: 0;
		border: none;
	}
	.pick legend {
		margin-bottom: var(--s2);
		padding: 0;
	}
	.pick-opt {
		position: relative;
		display: grid;
		gap: 2px;
		padding: var(--s4);
		border-radius: var(--r-md);
		border: 2px solid var(--line);
		cursor: pointer;
		transition-property: background-color, border-color, color;
		transition-duration: 150ms;
		transition-timing-function: var(--ease);
	}
	.pick-opt input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.pick-opt:has(input:focus-visible) {
		outline: 3px solid var(--ink);
		outline-offset: 3px;
	}
	.pick-name {
		font-family: var(--font-display);
		font-size: 32px;
		line-height: 1;
	}
	.pick-x {
		font-size: 14px;
		font-weight: 600;
	}
	.pick-opt.yes .pick-name {
		color: var(--yes);
	}
	.pick-opt.no .pick-name {
		color: var(--no);
	}
	.pick-opt.yes.on {
		background: var(--yes);
		border-color: var(--yes);
		color: #fff;
	}
	.pick-opt.no.on {
		background: var(--no);
		border-color: var(--no);
		color: #fff;
	}
	.pick-opt.on .pick-name {
		color: #fff;
	}
	.stake {
		position: relative;
	}
	.stake .input {
		padding-inline-end: 72px;
		font-size: 20px;
		font-weight: 600;
	}
	.unit {
		position: absolute;
		inset-inline-end: var(--s4);
		top: 50%;
		translate: 0 -50%;
		font-weight: 600;
		color: var(--ink-soft);
		pointer-events: none;
	}
	.quick {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.quick-btn {
		min-width: 56px;
		min-height: 40px;
		padding: 0 var(--s3);
		border: 2px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-weight: 600;
		cursor: pointer;
		transition: border-color 150ms var(--ease);
	}
	.quick-btn:hover,
	.quick-btn[aria-pressed='true'] {
		border-color: var(--ink);
	}
	.hint.warn {
		color: var(--no);
		font-weight: 600;
	}
	.estimate {
		display: grid;
		gap: var(--s1);
		padding: var(--s4);
		border-radius: var(--r-md);
		background: var(--cream-2);
	}

	/* Result */
	.result {
		display: grid;
		gap: var(--s3);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.result-title {
		font-size: clamp(56px, 6vw, 80px);
		line-height: 0.9;
	}
	.result.yes .result-title {
		color: var(--yes);
	}
	.result.no .result-title {
		color: var(--no);
	}

	/* Position */
	.position {
		display: grid;
		gap: var(--s3);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.pos-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.claimed {
		display: flex;
		align-items: center;
		gap: var(--s2);
		font-weight: 600;
		color: var(--yes);
	}
	.sk-ticket {
		height: 420px;
		border-radius: var(--r-xl);
	}
</style>
