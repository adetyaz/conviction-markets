<script lang="ts">
	import { wallet } from '../../lib/wallet.svelte';
	import { connection, explorerTx, PROGRAM_ID } from '../../lib/solana';
	import {
		fetchMarketsByAddress,
		fetchPositionsByUser,
		fromUsdcUnits,
		marketQuestion,
		payoutFor,
		type MarketAccount,
		type PositionAccount
	} from '../../lib/program';
	import { claimPayout } from '../../lib/actions';
	import { friendlyError } from '../../lib/errors';
	import { amount, countdown, marketStatus } from '../../lib/format';
	import { clock } from '../../lib/clock.svelte';
	import PageHero from '../../lib/components/PageHero.svelte';
	import StatusChip from '../../lib/components/StatusChip.svelte';
	import Notice from '../../lib/components/Notice.svelte';
	import Icon from '../../lib/components/Icon.svelte';

	type Row = { market: MarketAccount; position: PositionAccount; payout: number };

	let rows = $state<Row[] | null>(null);
	let errorMsg = $state('');
	let claiming = $state<string | null>(null);
	let claimError = $state<{ id: string; text: string } | null>(null);
	let claimed = $state<{ text: string; sig: string } | null>(null);

	async function load() {
		const user = wallet.publicKey;
		errorMsg = '';
		if (!user) return (rows = null);
		if (!PROGRAM_ID) {
			errorMsg = 'PUBLIC_PROGRAM_ID is not set in .env.';
			return;
		}
		rows = null;
		try {
			const positions = await fetchPositionsByUser(connection(), PROGRAM_ID, user);
			const markets = await fetchMarketsByAddress(connection(), positions.map((p) => p.market));
			const byAddr = new Map(markets.map((m) => [m.address.toBase58(), m]));
			rows = positions.flatMap((position) => {
				const market = byAddr.get(position.market.toBase58());
				return market ? [{ market, position, payout: fromUsdcUnits(payoutFor(market, position)) }] : [];
			});
		} catch (e) {
			errorMsg = friendlyError(e);
		}
	}

	$effect(() => {
		void wallet.account; // reload when the wallet changes
		load();
	});

	const now = $derived(clock.now);
	const groups = $derived.by(() => {
		const list = rows ?? [];
		const st = (r: Row) => marketStatus(r.market, now);
		return {
			claim: list.filter((r) => st(r) !== 'open' && st(r) !== 'closed' && !r.position.claimed && r.payout > 0),
			open: list.filter((r) => st(r) === 'open').sort((a, b) => Number(a.market.expiryTs - b.market.expiryTs)),
			waiting: list.filter((r) => st(r) === 'closed'),
			done: list.filter((r) => st(r) !== 'open' && st(r) !== 'closed' && (r.position.claimed || r.payout === 0))
		};
	});
	const toClaim = $derived(groups.claim.reduce((s, r) => s + r.payout, 0));
	const staked = $derived(
		(rows ?? []).reduce((s, r) => s + fromUsdcUnits(r.position.yesAmount + r.position.noAmount), 0)
	);
	const record = $derived.by(() => {
		const settled = (rows ?? []).filter((r) => r.market.outcome === 'yes' || r.market.outcome === 'no');
		const won = settled.filter((r) => r.payout > 0).length;
		return { won, lost: settled.length - won };
	});

	async function claim(r: Row) {
		const id = r.market.address.toBase58();
		claiming = id;
		claimError = null;
		claimed = null;
		try {
			const sig = await claimPayout(r.market);
			claimed = { text: `Claimed ${amount(r.payout)} tUSDC.`, sig };
			await load();
		} catch (e) {
			claimError = { id, text: friendlyError(e) };
		} finally {
			claiming = null;
		}
	}

	const SECTIONS = [
		{ key: 'claim', title: 'Ready to claim' },
		{ key: 'open', title: 'Open' },
		{ key: 'waiting', title: 'Waiting for settlement' },
		{ key: 'done', title: 'Finished' }
	] as const;
</script>

<svelte:head><title>My bets · Conviction Markets</title></svelte:head>

<PageHero kicker="Your positions">
	{#snippet title()}My<br />bets{/snippet}
</PageHero>

<section class="section wrap content">
	{#if !wallet.account}
		<div class="card empty">
			<p class="display display-sm">Connect a wallet to see your bets</p>
			<p class="muted">Your bets live on-chain under your wallet address. Connect it to see open bets and claim winnings.</p>
			<button class="btn btn-ink" onclick={() => wallet.openPicker()}><Icon name="wallet" size={18} /> Connect wallet</button>
		</div>
	{:else if errorMsg}
		<Notice title="Unable to load your bets">
			{errorMsg}
			{#snippet actions()}
				<button class="btn btn-ink btn-sm" onclick={load}><Icon name="refresh" size={16} /> Try again</button>
			{/snippet}
		</Notice>
	{:else if rows === null}
		<div class="skeleton sk-sum"></div>
		<div class="skeleton sk-row"></div>
		<div class="skeleton sk-row"></div>
	{:else if rows.length === 0}
		<div class="card empty">
			<p class="display display-sm">No bets yet</p>
			<p class="muted">Pick a market and back the caller, or fade them. Test USDC is free from your wallet menu.</p>
			<a class="btn btn-ink" href="/markets">Browse markets <Icon name="arrow-right" size={18} /></a>
		</div>
	{:else}
		<div class="summary texture-dark on-dark">
			<div class="tile yellow">
				<p class="display v num">{amount(toClaim)}</p>
				<p class="k">tUSDC ready to claim</p>
			</div>
			<div class="tile white">
				<p class="display v num">{amount(staked)}</p>
				<p class="k">tUSDC staked in total</p>
			</div>
			<div class="tile white">
				<p class="display v num">{record.won}–{record.lost}</p>
				<p class="k">Won–lost on settled markets</p>
			</div>
		</div>

		{#if claimed}
			<Notice tone="success">
				{claimed.text} <a href={explorerTx(claimed.sig)} target="_blank" rel="noreferrer">View transaction</a>
			</Notice>
		{/if}

		{#each SECTIONS as s (s.key)}
			{@const list = groups[s.key]}
			{#if list.length}
				<section class="group" aria-labelledby="g-{s.key}">
					<h2 id="g-{s.key}" class="label group-title">{s.title} <span class="num">{list.length}</span></h2>
					<ul class="bets">
						{#each list as r (r.market.address.toBase58())}
							{@const id = r.market.address.toBase58()}
							{@const st = marketStatus(r.market, now)}
							<li class="bet" class:highlight={s.key === 'claim'}>
								<div class="bet-main">
									<a class="q" href="/markets/{id}">{marketQuestion(r.market)}</a>
									<div class="bet-meta num">
										<StatusChip status={st} secondsLeft={Number(r.market.expiryTs) - now} />
										{#if r.position.yesAmount > 0n}<span class="chip chip-yes">YES {amount(fromUsdcUnits(r.position.yesAmount))}</span>{/if}
										{#if r.position.noAmount > 0n}<span class="chip chip-no">NO {amount(fromUsdcUnits(r.position.noAmount))}</span>{/if}
									</div>
								</div>
								<div class="bet-action">
									{#if s.key === 'claim'}
										<button class="btn btn-orange btn-sm" onclick={() => claim(r)} disabled={!!claiming}>
											{claiming === id ? 'Confirm in your wallet…' : `Claim ${amount(r.payout)} tUSDC`}
										</button>
									{:else if s.key === 'waiting'}
										<a class="btn btn-outline btn-sm" href="/markets/{id}">Settle</a>
									{:else if s.key === 'open'}
										<span class="hint num">Closes in {countdown(Number(r.market.expiryTs) - now)}</span>
									{:else if r.position.claimed}
										<span class="hint ok"><Icon name="check" size={16} /> Claimed</span>
									{:else}
										<span class="hint">Didn’t win</span>
									{/if}
								</div>
								{#if claimError?.id === id}
									<div class="bet-error"><Notice>{claimError.text}</Notice></div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/each}
	{/if}
</section>

<style>
	.content {
		display: grid;
		gap: var(--s6);
	}
	.empty {
		display: grid;
		gap: var(--s3);
		justify-items: start;
		max-width: 640px;
		padding: var(--s7);
		border-radius: var(--r-xl);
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
	.group {
		display: grid;
		gap: var(--s3);
	}
	.group-title {
		display: flex;
		align-items: center;
		gap: var(--s2);
		font-size: 20px;
	}
	.group-title span {
		color: var(--orange);
	}
	.bets {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--s3);
	}
	.bet {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: var(--s4);
		padding: var(--s5);
		border-radius: var(--r-lg);
		background: #fffaf0;
		box-shadow: var(--shadow);
	}
	@media (max-width: 640px) {
		.bet {
			grid-template-columns: 1fr;
		}
	}
	.bet.highlight {
		box-shadow: inset 0 0 0 2px var(--orange), var(--shadow);
	}
	.bet-main {
		display: grid;
		gap: var(--s2);
		min-width: 0;
	}
	.q {
		font-weight: 600;
		text-decoration: none;
	}
	.q:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.bet-meta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.ok {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--yes);
		font-weight: 600;
	}
	.bet-error {
		grid-column: 1 / -1;
	}
	.sk-sum {
		height: 160px;
		border-radius: var(--r-xl);
	}
	.sk-row {
		height: 96px;
		border-radius: var(--r-lg);
	}
</style>
