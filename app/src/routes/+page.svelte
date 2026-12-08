<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import type { ExtractedCall, MarketParams } from '../lib/schema';
	import { wallet } from '../lib/wallet.svelte';
	import { connection, PROGRAM_ID } from '../lib/solana';
	import { fetchMarkets, type MarketAccount, type Side } from '../lib/program';
	import { createMarket } from '../lib/actions';
	import { friendlyError } from '../lib/errors';
	import { hideTestMarkets, amount, dateTime, marketStatus, pool, usd } from '../lib/format';
	import { clock } from '../lib/clock.svelte';
	import Icon from '../lib/components/Icon.svelte';
	import Notice from '../lib/components/Notice.svelte';
	import MarketCard from '../lib/components/MarketCard.svelte';

	const MAX_CHARS = 2000;
	const DEMO_SECONDS = 5 * 60;
	const SUPPORTED = 'SOL, BTC, ETH, JUP, BONK and WIF';
	const CLOSE_OPTIONS = [1, 3, 7, 14, 30, 90];

	const EXAMPLES = [
		{ label: 'SOL to $300', text: 'Loaded up on SOL under 140. $300 by end of March, not selling a single one.' },
		{ label: 'ETH to $2k', text: 'ETH to 2k before 5k. Shorting every bounce this week.' },
		{ label: 'Recap, no call', text: 'SOL up 8% today, ETH flat, BTC chopping at 90k.' }
	];

	type Mode = 'make' | 'fade';
	let mode = $state<Mode>('make');
	let startEl = $state<HTMLElement>();
	async function start(m: Mode) {
		mode = m;
		await tick();
		startEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	// ---------- Shared: stake, demo mode, create ----------
	let stake = $state(25);
	let demo = $state(true);
	const stakeNum = $derived(Number(stake) || 0);
	const balance = $derived(wallet.usdc ?? 0);
	const shortfall = $derived(!!wallet.account && wallet.usdc !== null && stakeNum > balance);
	let faucetBusy = $state(false);
	let faucetNote = $state('');

	async function faucet() {
		faucetBusy = true;
		faucetNote = '';
		try {
			faucetNote = `Added ${await wallet.faucet()} test USDC to your wallet.`;
		} catch (e) {
			faucetNote = friendlyError(e);
		} finally {
			faucetBusy = false;
		}
	}

	/** Which create button is busy: 'make' or the index of a fade card. */
	let creating = $state<'make' | number | null>(null);
	let createErrors = $state<Record<string, string>>({});

	async function open(m: MarketParams, side: Side, key: 'make' | number) {
		createErrors = {};
		if (!wallet.publicKey) {
			createErrors[key] = 'wallet';
			return;
		}
		creating = key;
		try {
			const expiry = demo ? Math.floor(Date.now() / 1000) + DEMO_SECONDS : m.expiry_ts;
			const { market } = await createMarket(m, expiry, { side, amount: stakeNum });
			await goto(`/markets/${market.toBase58()}?created=${side === 'yes' ? 'make' : 'fade'}`);
		} catch (e) {
			createErrors[key] = friendlyError(e);
		} finally {
			creating = null;
		}
	}

	const cmp = (d: 'up' | 'down') => (d === 'up' ? 'at or above' : 'at or below');
	const closeText = (expiryTs: number) => (demo ? 'when the market closes' : `on ${dateTime(expiryTs)}`);

	// ---------- Make a call ----------
	type Asset = { symbol: string; name: string; price: number | null };
	let assets = $state<Asset[]>([]);
	let pricesError = $state('');
	let asset = $state('SOL');
	let direction = $state<'up' | 'down'>('up');
	let targetPrice = $state<number | null>(null);
	let days = $state(7);
	let handle = $state('');

	const spot = $derived(assets.find((a) => a.symbol === asset)?.price ?? null);
	const targetNum = $derived(Number(targetPrice) || 0);
	const alreadyTrue = $derived(
		spot != null && targetNum > 0 && (direction === 'up' ? targetNum <= spot : targetNum >= spot)
	);
	const makeExpiry = $derived(Math.floor(clock.now) + days * 86_400);
	const makeReady = $derived(targetNum > 0 && !alreadyTrue && stakeNum > 0);

	async function loadPrices() {
		pricesError = '';
		try {
			const res = await fetch('/api/prices');
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.message ?? `Prices unavailable (HTTP ${res.status}).`);
			assets = data.assets;
		} catch (e) {
			pricesError = friendlyError(e);
		}
	}

	async function makeCall(e: SubmitEvent) {
		e.preventDefault();
		createErrors = {};
		if (!wallet.publicKey) {
			createErrors.make = 'wallet';
			return;
		}
		creating = 'make';
		try {
			const res = await fetch('/api/call', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ asset_symbol: asset, direction, target_price: targetNum, timeframe_days: days, handle })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.message ?? `Unable to check the call (HTTP ${res.status}).`);
			creating = null;
			await open(data.market, 'yes', 'make');
		} catch (err) {
			createErrors.make = friendlyError(err);
		} finally {
			creating = null;
		}
	}

	// ---------- Fade a call: paste → extract ----------
	let text = $state('');
	let url = $state('');
	let loading = $state(false);
	let extractError = $state('');
	let reason = $state('');
	let results = $state<ExtractedCall[] | null>(null);
	let resultsEl = $state<HTMLElement>();

	const fadeStep = $derived(results ? 3 : loading ? 2 : 1);
	const tooLong = $derived(text.length > MAX_CHARS);
	const marketCount = $derived(results?.filter((r) => r.market).length ?? 0);

	async function extract() {
		loading = true;
		extractError = '';
		results = null;
		createErrors = {};
		try {
			const res = await fetch('/api/extract', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ text, url })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.message ?? `The AI service returned HTTP ${res.status}.`);
			reason = data.reason;
			results = data.calls;
			await tick();
			resultsEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
			resultsEl?.focus({ preventScroll: true });
		} catch (e) {
			extractError = friendlyError(e);
		} finally {
			loading = false;
		}
	}

	function useExample(t: string) {
		text = t;
		results = null;
		extractError = '';
	}

	const questionFor = (m: MarketParams) =>
		demo ? `Will ${m.asset_symbol} be ${cmp(m.direction)} ${usd(m.threshold_price_usd)} when the market closes?` : m.question;

	// ---------- Live markets ----------
	let markets = $state<MarketAccount[] | null>(null);
	let marketsError = $state('');

	async function loadMarkets() {
		marketsError = '';
		markets = null;
		if (!PROGRAM_ID) {
			markets = [];
			return;
		}
		try {
			markets = hideTestMarkets(await fetchMarkets(connection(), PROGRAM_ID));
		} catch (e) {
			marketsError = friendlyError(e);
		}
	}
	onMount(() => {
		loadMarkets();
		loadPrices();
	});

	/** Open markets with the biggest pools first, then the newest of the rest. */
	const featured = $derived.by(() => {
		if (!markets) return [];
		const now = clock.now;
		const open = markets.filter((m) => marketStatus(m, now) === 'open').sort((a, b) => pool(b) - pool(a));
		const rest = markets.filter((m) => marketStatus(m, now) !== 'open');
		return [...open, ...rest].slice(0, 3);
	});

	const STEPS = [
		{ id: 'paste', title: 'Make or fade a call', body: 'Make your own call on a coin, or paste someone’s post from X to bet against it.' },
		{ id: 'create', title: 'Stake on it', body: 'One wallet signature opens the market with your stake already in it.' },
		{ id: 'bet', title: 'Others back or fade', body: 'Share it to X. Anyone can back the call or fade it. The odds move with every bet.' },
		{ id: 'settle', title: 'Settle and claim', body: 'At the close, the market settles on the CoinGecko price. Winners split the whole pool.' }
	];
</script>

<svelte:head>
	<title>PutUp · Put your money where your mouth is</title>
</svelte:head>

<!-- ================= Hero ================= -->
<section class="hero texture on-orange">
	<div class="wrap hero-grid">
		<div class="hero-copy">
			<h1 class="display hero-title">Call it.<br />Stake it.</h1>
			<p class="lede hero-lede">
				Calls on Crypto Twitter cost nothing to make. Here they cost something. Stake on your own call, or fade someone else’s.
				Everyone else backs you or fades you, and the market settles on the real price.
			</p>
		</div>

		<figure class="post-card" aria-label="Example: a staked call">
			<div class="post">
				<div class="who">
					<span class="avatar" aria-hidden="true">EX</span>
					<span>
						<span class="name">Example caller</span>
						<span class="handle">Example post</span>
					</span>
				</div>
				<blockquote>Loaded up on SOL under 140. $300 by end of March, not selling a single one.</blockquote>
			</div>
			<div class="post-market">
				<p class="label">Staked 50 tUSDC on it</p>
				<p class="display q">SOL ▲ $300 by Mar 31?</p>
				<div class="mini-bar" aria-hidden="true"><span style:flex-grow="36"></span><span style:flex-grow="64"></span></div>
				<p class="mini-odds num"><span>Back 36%</span><span>Fade 64%</span></p>
			</div>
			<figcaption class="visually-hidden">Example: a caller stakes 50 test USDC on SOL reaching $300 by March 31. 36% of the pool backs the call, 64% fades it.</figcaption>
		</figure>
	</div>

	<div class="hero-foot">
		<nav class="tab" aria-label="Get started">
			<a href="#start" class="tab-link" class:current={mode === 'make'} onclick={(e) => (e.preventDefault(), start('make'))}>Make a call <Icon name="arrow-right" size={18} /></a>
			<a href="#start" class="tab-link" class:current={mode === 'fade'} onclick={(e) => (e.preventDefault(), start('fade'))}>Fade a call <Icon name="arrow-right" size={18} /></a>
			<a href="/markets" class="tab-link">Browse markets <Icon name="arrow-right" size={18} /></a>
		</nav>
		<p class="display tagline">Put money<br />behind it</p>
	</div>
</section>

<!-- ================= Make or fade ================= -->
<section id="start" class="section paste" bind:this={startEl}>
	<div class="wrap paste-grid">
		<div class="paste-intro">
			<p class="ghost display" aria-hidden="true">{mode === 'make' ? 'Call' : 'Fade'}</p>
			<div class="modes" role="radiogroup" aria-label="What do you want to do?">
				<button type="button" role="radio" aria-checked={mode === 'make'} class="mode" class:on={mode === 'make'} onclick={() => (mode = 'make')}>Make a call</button>
				<button type="button" role="radio" aria-checked={mode === 'fade'} class="mode" class:on={mode === 'fade'} onclick={() => (mode = 'fade')}>Fade a call</button>
			</div>
			{#if mode === 'make'}
				<h2 class="display display-md">Make a call.<br />Put money <span class="accent">behind it.</span></h2>
				<p class="intro-copy">
					Pick a coin, a target and a date, then stake on it. If you’re right, you win the money of everyone who faded you.
					Every call goes on your on-chain track record.
				</p>
			{:else}
				<h2 class="display display-md">Fade a call.<br />Bet <span class="accent">against it.</span></h2>
				<p class="intro-copy">
					Seen a loud call you think is wrong? Paste the post. We find the call, and you open the market by staking against it.
					If the caller is wrong, you win.
				</p>
				<ol class="steps" aria-label="Progress">
					{#each ['Paste the post', 'We find the call', 'Stake against it'] as label, i (label)}
						{@const n = i + 1}
						<li class:active={fadeStep === n} class:done={fadeStep > n} aria-current={fadeStep === n ? 'step' : undefined}>
							<span class="step-mark" aria-hidden="true">{fadeStep > n ? '✓' : n}</span>
							<span class="step-text">
								<span class="label">{label}</span>
								{#if fadeStep === n}
									<span class="step-body">
										{#if n === 1}Paste the whole post. Add the link so the caller’s record shows on the scoreboard.
										{:else if n === 2}Reading the post and checking live prices…
										{:else}Pick a call below, set your stake and sign once.{/if}
									</span>
								{/if}
							</span>
						</li>
					{/each}
				</ol>
			{/if}
		</div>

		{#snippet stakeField(id: string)}
			<div class="field">
				<label for={id}>Your stake</label>
				<div class="stake">
					<input {id} class="input num" type="number" inputmode="decimal" min="1" step="1" bind:value={stake} aria-invalid={shortfall} aria-describedby="{id}-hint" />
					<span class="unit">tUSDC</span>
				</div>
				<div class="quick">
					{#each [10, 25, 50] as q (q)}
						<button type="button" class="quick-btn" onclick={() => (stake = q)} aria-pressed={stakeNum === q}>{q}</button>
					{/each}
				</div>
				<p id="{id}-hint" class="hint num" class:over={shortfall}>
					{#if !wallet.account}You’ll connect a wallet next. Test USDC is free.
					{:else if wallet.usdc === null}Checking your balance…
					{:else if shortfall}You have {amount(balance)} tUSDC.
						<button type="button" class="link-btn" onclick={faucet} disabled={faucetBusy}>{faucetBusy ? 'Sending…' : 'Get 100 test USDC'}</button>
					{:else}Balance: {amount(balance)} tUSDC{#if balance < 100}
						· <button type="button" class="link-btn" onclick={faucet} disabled={faucetBusy}>{faucetBusy ? 'Sending…' : 'Get 100 test USDC'}</button>{/if}{/if}
				</p>
				{#if faucetNote}<p class="hint" role="status">{faucetNote}</p>{/if}
			</div>
		{/snippet}

		{#snippet demoSwitch()}
			<label class="switch">
				<input type="checkbox" role="switch" bind:checked={demo} />
				<span class="track" aria-hidden="true"></span>
				<span>
					<span class="switch-label">Demo mode</span>
					<span class="hint">Closes 5 minutes after you open it, so you can settle and claim live.</span>
				</span>
			</label>
		{/snippet}

		{#snippet createError(key: string, what: string)}
			{#if createErrors[key] === 'wallet'}
				<Notice title="Connect a wallet to {what}">
					Opening a market costs a tiny amount of devnet SOL plus your stake.
					{#snippet actions()}
						<button type="button" class="btn btn-ink btn-sm" onclick={() => wallet.openPicker()}>Connect wallet</button>
					{/snippet}
				</Notice>
			{:else if createErrors[key]}
				<Notice title="Unable to open the market">{createErrors[key]}</Notice>
			{/if}
		{/snippet}

		{#if mode === 'make'}
			<form class="card paste-form" onsubmit={makeCall}>
				<fieldset class="field plain">
					<legend class="field-label">Coin</legend>
					{#if pricesError}
						<Notice title="Unable to load prices">
							{pricesError}
							{#snippet actions()}
								<button type="button" class="btn btn-ink btn-sm" onclick={loadPrices}><Icon name="refresh" size={16} /> Try again</button>
							{/snippet}
						</Notice>
					{/if}
					<div class="coins">
						{#each assets.length ? assets : SUPPORTED.replace(' and', ',').split(', ').map((s) => ({ symbol: s, name: s, price: null })) as a (a.symbol)}
							<label class="coin" class:on={asset === a.symbol}>
								<input type="radio" name="asset" value={a.symbol} bind:group={asset} />
								<span class="coin-sym">{a.symbol}</span>
								<span class="coin-price num">{a.price != null ? usd(a.price) : '…'}</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<fieldset class="field plain">
					<legend class="field-label">Your call</legend>
					<div class="dir">
						<label class="dir-opt up" class:on={direction === 'up'}>
							<input type="radio" name="direction" value="up" bind:group={direction} /> ▲ Goes up to
						</label>
						<label class="dir-opt down" class:on={direction === 'down'}>
							<input type="radio" name="direction" value="down" bind:group={direction} /> ▼ Drops to
						</label>
					</div>
				</fieldset>

				<div class="field-row">
					<div class="field">
						<label for="target">Target price</label>
						<div class="stake">
							<span class="unit pre">$</span>
							<input id="target" class="input num" type="number" inputmode="decimal" min="0" step="any" bind:value={targetPrice} placeholder={spot ? String(Math.round(spot * (direction === 'up' ? 1.2 : 0.8) * 100) / 100) : ''} aria-invalid={alreadyTrue} aria-describedby="target-hint" required />
						</div>
						<p id="target-hint" class="hint num" class:over={alreadyTrue}>
							{#if alreadyTrue}{asset} is already {direction === 'up' ? 'above' : 'below'} that ({usd(spot ?? 0)}). Pick a target {direction === 'up' ? 'above' : 'below'} today’s price.
							{:else if spot}{asset} now: {usd(spot)}{/if}
						</p>
					</div>
					<div class="field">
						<label for="days">Closes in</label>
						<select id="days" class="input" bind:value={days} disabled={demo}>
							{#each CLOSE_OPTIONS as d (d)}<option value={d}>{d} day{d === 1 ? '' : 's'}</option>{/each}
						</select>
						<p class="hint">{demo ? 'Demo mode: 5 minutes' : dateTime(makeExpiry)}</p>
					</div>
				</div>

				<div class="field">
					<label for="handle">Your X handle <span class="optional">Optional</span></label>
					<div class="stake">
						<span class="unit pre">@</span>
						<input id="handle" class="input" type="text" bind:value={handle} maxlength="16" autocomplete="off" spellcheck="false" placeholder="yourhandle" aria-describedby="handle-hint" />
					</div>
					<p id="handle-hint" class="hint">Puts the call on your track record in the callers scoreboard.</p>
				</div>

				{#if targetNum > 0 && !alreadyTrue}
					<div class="preview">
						<p class="label">Your market</p>
						<p class="preview-q">Will {asset} be {cmp(direction)} {usd(targetNum)} {closeText(makeExpiry)}?</p>
						<p class="hint">You back it with your stake. Anyone can fade you.</p>
					</div>
				{/if}

				{@render stakeField('make-stake')}
				{@render demoSwitch()}

				<button type="submit" class="btn btn-ink btn-block" disabled={creating !== null || !makeReady}>
					{#if creating === 'make'}Confirm in your wallet…{:else}Stake {amount(stakeNum)} tUSDC on my call <Icon name="arrow-right" size={18} />{/if}
				</button>
				{@render createError('make', 'make this call')}
			</form>
		{:else}
			<form
				class="card paste-form"
				onsubmit={(e) => {
					e.preventDefault();
					if (!tooLong) extract();
				}}
			>
				<div class="field">
					<label for="post-text">Post text</label>
					<textarea
						id="post-text"
						class="input"
						bind:value={text}
						placeholder="SOL to $300 by March. Loading up under 140."
						aria-describedby="post-count"
						aria-invalid={tooLong}
						required
					></textarea>
					<p id="post-count" class="hint num" class:over={tooLong}>
						{#if tooLong}Shorten the post to {MAX_CHARS.toLocaleString()} characters or fewer ({text.length.toLocaleString()} now).
						{:else}{text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters{/if}
					</p>
				</div>

				<div class="field">
					<label for="post-url">Link to the post <span class="optional">Optional</span></label>
					<input id="post-url" class="input" type="url" bind:value={url} placeholder="https://x.com/handle/status/123…" inputmode="url" />
				</div>

				<div class="examples">
					<p class="hint">No post handy? Try an example:</p>
					<div class="chips">
						{#each EXAMPLES as ex (ex.label)}
							<button type="button" class="example" onclick={() => useExample(ex.text)} aria-pressed={text === ex.text}>{ex.label}</button>
						{/each}
					</div>
				</div>

				<button type="submit" class="btn btn-ink btn-block" disabled={loading || !text.trim() || tooLong}>
					{#if loading}Reading the post…{:else}Find the call <Icon name="arrow-right" size={18} />{/if}
				</button>

				{#if extractError}
					<Notice title="Unable to read the post">
						{extractError}
						{#snippet actions()}
							<button type="button" class="btn btn-ink btn-sm" onclick={extract}>
								<Icon name="refresh" size={16} /> Try again
							</button>
						{/snippet}
					</Notice>
				{/if}
			</form>

			{#if results}
				<div class="results" bind:this={resultsEl} tabindex="-1" aria-labelledby="results-title">
					<div class="results-head">
						<h2 id="results-title" class="display display-sm">
							{#if results.length === 0}No trading call in this post
							{:else if marketCount === 0}Found {results.length === 1 ? 'a call' : `${results.length} calls`}, but no market
							{:else}Found {marketCount === 1 ? 'a call' : `${marketCount} calls`} you can fade{/if}
						</h2>
						{#if marketCount > 0}{@render demoSwitch()}{/if}
					</div>

					{#if results.length === 0}
						<div class="card empty">
							<p class="empty-title">We couldn't find a price call</p>
							{#if reason}<p class="muted">{reason}</p>{/if}
							<p class="muted">A call names a coin and a direction, like “SOL to $300 by March”. We support {SUPPORTED}.</p>
							<div class="chips">
								<button type="button" class="btn btn-outline btn-sm" onclick={() => useExample(EXAMPLES[0].text)}>Use an example call</button>
							</div>
						</div>
					{/if}

					<div class="call-grid">
						{#each results as r, i (i)}
							{#if r.market}
								{@const m = r.market}
								<article class="call texture on-orange">
									<div class="call-top">
										<span class="chip chip-ink">{r.call.direction === 'up' ? '▲ Bullish' : '▼ Bearish'}</span>
										<span class="chip chip-outline conf">{r.call.confidence} confidence</span>
									</div>
									<p class="display call-title num">{m.asset_symbol} {m.direction === 'up' ? '▲' : '▼'} {usd(m.threshold_price_usd)}</p>
									<blockquote>“{r.call.quote}”</blockquote>
									<h3 class="question">{questionFor(m)}</h3>
									<dl class="facts">
										<div><dt>Price now</dt><dd class="num">{usd(m.spot_price_usd)}</dd></div>
										<div><dt>Closes</dt><dd>{demo ? '5 min after opening' : dateTime(m.expiry_ts)}</dd></div>
										{#if m.defaults_used.length}
											<div class="wide"><dt>We filled in</dt><dd>{m.defaults_used.join(', ')}</dd></div>
										{/if}
									</dl>
									{@render stakeField(`fade-stake-${i}`)}
									<button type="button" class="btn btn-ink btn-block" onclick={() => open(m, 'no', i)} disabled={creating !== null || !(stakeNum > 0)}>
										{#if creating === i}Confirm in your wallet…{:else}Fade it: stake {amount(stakeNum)} tUSDC against <Icon name="arrow-right" size={18} />{/if}
									</button>
									{@render createError(String(i), 'fade this call')}
								</article>
							{:else}
								<article class="card skipped">
									<p class="label muted">{r.call.direction === 'up' ? '▲ Bullish' : '▼ Bearish'} · {r.call.asset_symbol}</p>
									<p class="skipped-title">No market for {r.call.asset_symbol}</p>
									<p class="muted">{r.skipped_reason}</p>
									<p class="hint">Markets work for {SUPPORTED}.</p>
								</article>
							{/if}
						{/each}
					</div>
				</div>
			{/if}
		{/if}
	</div>
</section>

<!-- ================= Live markets ================= -->
<section class="section live texture-dark on-dark" aria-labelledby="live-title">
	<div class="wrap">
		<div class="split-head">
			<h2 id="live-title" class="display display-md">Live<br />markets</h2>
			<div class="split-copy">
				<p>
					Back a call if you think it comes true, fade it if you don’t. Every market settles on the CoinGecko price at the close.
					<strong class="hl">Winners split the whole pool</strong>, so the less popular side pays more.
				</p>
				<a class="btn btn-outline btn-sm" href="/markets">See all markets <Icon name="arrow-right" size={16} /></a>
			</div>
		</div>

		{#if marketsError}
			<Notice title="Unable to load markets">
				{marketsError}
				{#snippet actions()}
					<button class="btn btn-ink btn-sm" onclick={loadMarkets}><Icon name="refresh" size={16} /> Try again</button>
				{/snippet}
			</Notice>
		{:else if markets === null}
			<div class="market-grid" aria-busy="true" aria-label="Loading markets">
				{#each [0, 1, 2] as i (i)}<div class="skeleton sk-card"></div>{/each}
			</div>
		{:else if featured.length === 0}
			<div class="live-empty">
				<p class="display display-sm">No markets yet</p>
				<p>Make the first call.</p>
				<button class="btn btn-cream btn-sm" onclick={() => start('make')}>Make a call</button>
			</div>
		{:else}
			<div class="market-grid">
				{#each featured as m (m.address.toBase58())}<MarketCard market={m} />{/each}
			</div>
		{/if}
	</div>
</section>

<!-- ================= How it works ================= -->
<section class="section how" aria-labelledby="how-title">
	<div class="wrap">
		<div class="split-head">
			<h2 id="how-title" class="display display-md">From call to payout<br />in <span class="accent">four steps.</span></h2>
			<p class="split-copy with-spark">
				<span class="spark" aria-hidden="true"><Icon name="spark" size={22} /></span>
				Everything runs on Solana devnet with test USDC, so you can try the whole loop for free.
			</p>
		</div>

		<ol class="rows">
			{#each STEPS as s, i (s.id)}
				<li>
					<a class="row" class:feature={i === 2} href="/how-it-works#{s.id}">
						<span class="row-n display num" aria-hidden="true">0{i + 1}</span>
						<span class="row-title label">{s.title}</span>
						<span class="row-body">{s.body}</span>
						<span class="arrow-circle" class:filled={i === 2} aria-hidden="true"><Icon name="arrow-right" size={18} /></span>
					</a>
				</li>
			{/each}
		</ol>
	</div>
</section>

<style>
	/* ---------- Hero ---------- */
	.hero {
		position: relative;
		color: var(--cream);
		padding-top: calc(var(--header-h) + var(--s5));
	}
	.hero-grid {
		display: grid;
		gap: var(--s6);
		align-items: center;
		padding-bottom: var(--s6);
	}
	@media (min-width: 1000px) {
		.hero-grid {
			grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr);
		}
	}
	.hero-title {
		font-size: clamp(72px, 12.5vw, 168px);
		line-height: 0.94;
	}
	.hero-lede {
		margin-top: var(--s5);
		color: var(--ink);
		font-size: 18px;
	}

	.post-card {
		margin: 0;
		justify-self: center;
		width: min(400px, 100%);
		rotate: 3deg;
		border-radius: var(--r-xl);
		background: var(--cream);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
		overflow: hidden;
	}
	@media (max-width: 999px) {
		.post-card {
			rotate: 0deg;
			justify-self: start;
		}
	}
	.post {
		display: grid;
		gap: var(--s3);
		padding: var(--s5);
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--s3);
		font-size: 14px;
	}
	.avatar {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--yellow);
		font-family: var(--font-label);
		font-weight: 700;
	}
	.name {
		display: block;
		font-weight: 700;
	}
	.handle {
		color: var(--ink-soft);
	}
	.post blockquote {
		margin: 0;
		font-size: 17px;
		line-height: 1.45;
	}
	.post-market {
		display: grid;
		gap: var(--s2);
		padding: var(--s5);
		background: var(--yellow);
	}
	.post-market .q {
		font-size: 30px;
		line-height: 1;
	}
	.mini-bar {
		display: flex;
		gap: 3px;
		height: 10px;
	}
	.mini-bar span {
		border-radius: 999px;
		background: var(--yes);
	}
	.mini-bar span + span {
		background: var(--no);
	}
	.mini-odds {
		display: flex;
		justify-content: space-between;
		font-family: var(--font-label);
		font-weight: 700;
		letter-spacing: 0.04em;
	}

	.hero-foot {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--s5);
	}
	/* The cream tab "cut out" of the hero's bottom edge, as in the reference. */
	.tab {
		display: grid;
		gap: var(--s1);
		width: min(100%, 440px);
		padding: var(--s5) var(--s5) var(--s5) max(var(--gutter), calc((100vw - var(--max)) / 2 + var(--gutter)));
		margin-bottom: -1px;
		background: var(--cream);
		border-start-end-radius: var(--r-xl);
		box-sizing: content-box;
	}
	.tab-link {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 52px;
		padding-inline: var(--s4);
		border-radius: var(--r-sm);
		color: var(--ink);
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 19px;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		text-decoration: none;
		transition: background-color 150ms var(--ease);
	}
	.tab-link:hover {
		background: var(--cream-2);
	}
	.tab-link.current {
		background: var(--ink);
		color: var(--cream);
	}
	.tab-link.current :global(svg) {
		color: var(--orange-hot);
	}
	.tagline {
		padding-inline-end: max(var(--gutter), calc((100vw - var(--max)) / 2 + var(--gutter)));
		padding-bottom: var(--s5);
		font-size: clamp(28px, 3.2vw, 40px);
		text-align: end;
		line-height: 1;
	}
	@media (max-width: 720px) {
		.tab {
			width: 100%;
			box-sizing: border-box;
			padding-inline: var(--gutter);
			border-start-start-radius: var(--r-xl);
		}
		.tagline {
			display: none;
		}
	}

	/* ---------- Paste ---------- */
	.paste-grid {
		display: grid;
		gap: var(--s7);
	}
	@media (min-width: 960px) {
		.paste-grid {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
			align-items: start;
		}
	}
	.paste-intro {
		position: relative;
		display: grid;
		gap: var(--s6);
	}
	.paste-intro h2 {
		position: relative;
	}
	.ghost {
		position: absolute;
		top: -0.32em;
		inset-inline-end: 0;
		font-size: clamp(120px, 16vw, 220px);
		line-height: 1;
		color: var(--cream-2);
		pointer-events: none;
		user-select: none;
	}
	.steps {
		position: relative;
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--s2);
		max-width: 440px;
	}
	.steps li {
		display: flex;
		align-items: flex-start;
		gap: var(--s3);
		padding: var(--s3) var(--s4);
		border-radius: var(--r-md);
		transition: background-color 200ms var(--ease);
	}
	.steps li.active {
		background: var(--ink);
		color: var(--cream);
	}
	.step-mark {
		display: grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 24px;
		font-family: var(--font-label);
		font-weight: 700;
		color: var(--orange);
	}
	.steps li.done .step-mark {
		color: var(--yes);
	}
	.steps li.active .step-mark {
		color: var(--orange-hot);
	}
	.step-text {
		display: grid;
		gap: var(--s1);
		padding-top: 2px;
	}
	.step-body {
		font-size: 14px;
		color: rgb(255 243 214 / 0.8);
	}

	.paste-form {
		display: grid;
		gap: var(--s5);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.optional {
		margin-inline-start: var(--s2);
		font-family: var(--font-body);
		font-weight: 500;
		font-size: 13px;
		letter-spacing: 0;
		text-transform: none;
		color: var(--ink-soft);
	}
	.hint.over {
		color: var(--no);
		font-weight: 600;
	}
	.examples {
		display: grid;
		gap: var(--s2);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.example {
		min-height: 40px;
		padding: 0 var(--s4);
		border: 2px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
		transition-property: background-color, border-color, scale;
		transition-duration: 150ms;
		transition-timing-function: var(--ease);
	}
	.example:hover {
		border-color: var(--ink);
	}
	.example:active {
		scale: 0.96;
	}
	.example[aria-pressed='true'] {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--cream);
	}

	/* ---------- Results ---------- */
	.results {
		display: grid;
		gap: var(--s5);
		scroll-margin-top: var(--s5);
	}
	.results:focus {
		outline: none;
	}
	@media (min-width: 960px) {
		.results {
			grid-column: 1 / -1;
		}
	}
	.results-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--s4);
	}
	.switch {
		display: flex;
		align-items: flex-start;
		gap: var(--s3);
		max-width: 380px;
		cursor: pointer;
	}
	.switch input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.track {
		position: relative;
		flex: none;
		width: 48px;
		height: 28px;
		border-radius: 999px;
		background: var(--cream-3);
		transition: background-color 150ms var(--ease);
	}
	.track::after {
		content: '';
		position: absolute;
		top: 3px;
		inset-inline-start: 3px;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: #fff;
		box-shadow: var(--shadow);
		transition: translate 150ms var(--ease);
	}
	.switch input:checked + .track {
		background: var(--ink);
	}
	.switch input:checked + .track::after {
		translate: 20px 0;
	}
	:global([dir='rtl']) .switch input:checked + .track::after {
		translate: -20px 0;
	}
	.switch input:focus-visible + .track {
		outline: 3px solid var(--ink);
		outline-offset: 3px;
	}
	.switch-label {
		display: block;
		font-weight: 700;
	}

	.call-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: var(--s5);
	}
	.call {
		display: grid;
		gap: var(--s4);
		align-content: start;
		padding: var(--s6);
		border-radius: var(--r-xl);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	.call-top {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
	}
	.conf {
		color: var(--ink);
	}
	.call-title {
		font-size: clamp(40px, 5vw, 56px);
		line-height: 0.95;
		color: var(--cream);
	}
	.call blockquote {
		margin: 0;
		padding-inline-start: var(--s3);
		border-inline-start: 3px solid var(--ink);
		font-style: italic;
	}
	.question {
		font-size: 18px;
		font-weight: 700;
		line-height: 1.35;
		text-wrap: pretty;
	}
	.facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--s3);
		margin: 0;
	}
	.facts .wide {
		grid-column: 1 / -1;
	}
	.facts dt {
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 14px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.facts dd {
		margin: 0;
		font-weight: 600;
	}
	.skipped {
		display: grid;
		gap: var(--s2);
		align-content: start;
		background: transparent;
		box-shadow: inset 0 0 0 2px var(--line);
		border-radius: var(--r-xl);
		padding: var(--s6);
	}
	.skipped-title,
	.empty-title {
		font-weight: 700;
		font-size: 18px;
	}
	.empty {
		display: grid;
		gap: var(--s2);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}

	/* ---------- Live markets ---------- */
	.live {
		color: var(--cream);
	}
	.split-head {
		display: grid;
		gap: var(--s5);
		margin-bottom: var(--s7);
	}
	@media (min-width: 860px) {
		.split-head {
			grid-template-columns: 1fr 1fr;
			align-items: end;
		}
	}
	.split-copy {
		display: grid;
		gap: var(--s4);
		justify-items: start;
		max-width: 46ch;
		font-size: 15px;
	}
	.hl {
		color: var(--yellow);
	}
	.market-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: var(--s5);
	}
	.sk-card {
		height: 260px;
		border-radius: var(--r-lg);
		opacity: 0.12;
	}
	.live-empty {
		display: grid;
		gap: var(--s3);
		justify-items: start;
		padding: var(--s6);
		border-radius: var(--r-xl);
		box-shadow: inset 0 0 0 2px var(--line-on-ink);
	}

	/* ---------- How it works rows ---------- */
	.with-spark {
		display: flex;
		gap: var(--s3);
		align-items: flex-start;
	}
	.spark {
		color: var(--ink);
		margin-top: 2px;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line);
	}
	.rows li {
		border-bottom: 1px solid var(--line);
	}
	.row {
		display: grid;
		grid-template-columns: auto 1fr auto;
		grid-template-areas: 'n title arrow' 'n body arrow';
		align-items: center;
		gap: var(--s1) var(--s5);
		padding: var(--s5);
		margin-block: var(--s2);
		border-radius: var(--r-lg);
		text-decoration: none;
		transition: background-color 150ms var(--ease);
	}
	@media (min-width: 860px) {
		.row {
			grid-template-columns: 72px minmax(200px, 1fr) 1.4fr auto;
			grid-template-areas: 'n title body arrow';
			padding-block: var(--s6);
		}
	}
	.row:hover {
		background: var(--cream-2);
	}
	.row.feature {
		background: var(--ink);
		color: var(--cream);
	}
	.row-n {
		grid-area: n;
		font-size: 32px;
		color: var(--orange);
	}
	.row-title {
		grid-area: title;
		font-size: 24px;
	}
	.row-body {
		grid-area: body;
		font-size: 15px;
		max-width: 48ch;
	}
	.row .arrow-circle {
		grid-area: arrow;
	}
	.row:hover .arrow-circle:not(.filled) {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--cream);
	}
	/* ---------- Make or fade ---------- */
	.modes {
		position: relative;
		display: inline-flex;
		justify-self: start;
		gap: var(--s1);
		padding: var(--s1);
		border-radius: 999px;
		background: var(--cream-2);
	}
	.mode {
		min-height: 44px;
		padding: 0 var(--s5);
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--ink);
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 16px;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		cursor: pointer;
		transition: background-color 150ms var(--ease);
	}
	.mode.on {
		background: var(--ink);
		color: var(--cream);
	}
	.mode:focus-visible {
		outline: 3px solid var(--ink);
		outline-offset: 2px;
	}
	.intro-copy {
		position: relative;
		max-width: 46ch;
		font-size: 16px;
	}
	.field.plain {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.coins {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
		gap: var(--s2);
	}
	.coin,
	.dir-opt {
		position: relative;
		display: grid;
		gap: 2px;
		padding: var(--s3);
		border: 2px solid var(--line);
		border-radius: var(--r-md);
		cursor: pointer;
		transition-property: border-color, background-color;
		transition-duration: 150ms;
		transition-timing-function: var(--ease);
	}
	.coin input,
	.dir-opt input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.coin:hover,
	.dir-opt:hover {
		border-color: var(--ink);
	}
	.coin.on,
	.dir-opt.on {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--cream);
	}
	.coin:has(input:focus-visible),
	.dir-opt:has(input:focus-visible) {
		outline: 3px solid var(--ink);
		outline-offset: 2px;
	}
	.coin-sym {
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 17px;
	}
	.coin-price {
		font-size: 13px;
		opacity: 0.8;
	}
	.dir {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--s2);
	}
	.dir-opt {
		font-weight: 700;
		text-align: center;
	}
	.field-row {
		display: grid;
		gap: var(--s4);
	}
	@media (min-width: 560px) {
		.field-row {
			grid-template-columns: 1fr 1fr;
		}
	}
	.stake {
		display: flex;
		align-items: center;
		gap: var(--s2);
	}
	.stake .input {
		flex: 1;
		min-width: 0;
	}
	.unit {
		font-weight: 700;
	}
	.quick {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
		margin-top: var(--s2);
	}
	.quick-btn {
		min-height: 36px;
		min-width: 48px;
		padding: 0 var(--s3);
		border: 2px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-weight: 700;
		cursor: pointer;
	}
	.quick-btn:hover {
		border-color: var(--ink);
	}
	.quick-btn[aria-pressed='true'] {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--cream);
	}
	.link-btn {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 700;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.preview {
		display: grid;
		gap: var(--s1);
		padding: var(--s4);
		border-radius: var(--r-md);
		background: var(--yellow);
	}
	.preview-q {
		font-size: 18px;
		font-weight: 700;
		line-height: 1.35;
		text-wrap: pretty;
	}
	.call .field label,
	.call .hint {
		color: var(--ink);
	}
</style>
