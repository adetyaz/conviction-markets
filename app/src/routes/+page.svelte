<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import type { ExtractedCall, MarketParams } from '../lib/schema';
	import { wallet } from '../lib/wallet.svelte';
	import { connection, PROGRAM_ID } from '../lib/solana';
	import { fetchMarkets, type MarketAccount } from '../lib/program';
	import { createMarket } from '../lib/actions';
	import { friendlyError } from '../lib/errors';
	import { dateTime, marketStatus, pool, usd } from '../lib/format';
	import { clock } from '../lib/clock.svelte';
	import Icon from '../lib/components/Icon.svelte';
	import Notice from '../lib/components/Notice.svelte';
	import MarketCard from '../lib/components/MarketCard.svelte';

	const MAX_CHARS = 2000;
	const DEMO_SECONDS = 5 * 60;
	const SUPPORTED = 'SOL, BTC, ETH, JUP, BONK and WIF';

	const EXAMPLES = [
		{ label: 'SOL to $300', text: 'Loaded up on SOL under 140. $300 by end of March, not selling a single one.' },
		{ label: 'ETH to $2k', text: 'ETH to 2k before 5k. Shorting every bounce this week.' },
		{ label: 'Recap, no call', text: 'SOL up 8% today, ETH flat, BTC chopping at 90k.' }
	];

	// ---------- Paste → extract ----------
	let text = $state('');
	let url = $state('');
	let loading = $state(false);
	let extractError = $state('');
	let reason = $state('');
	let results = $state<ExtractedCall[] | null>(null);
	let resultsEl = $state<HTMLElement>();

	const step = $derived(results ? 3 : loading ? 2 : 1);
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

	// ---------- Create market ----------
	let demo = $state(true);
	let creating = $state<number | null>(null);
	let createErrors = $state<Record<number, string>>({});

	async function create(m: MarketParams, i: number) {
		createErrors = {};
		if (!wallet.publicKey) {
			createErrors[i] = 'wallet';
			return;
		}
		creating = i;
		try {
			const expiry = demo ? Math.floor(Date.now() / 1000) + DEMO_SECONDS : m.expiry_ts;
			const { market } = await createMarket(m, expiry);
			await goto(`/markets/${market.toBase58()}?created=1`);
		} catch (e) {
			createErrors[i] = friendlyError(e);
		} finally {
			creating = null;
		}
	}

	const questionFor = (m: MarketParams) =>
		demo
			? `Will ${m.asset_symbol} be ${m.direction === 'up' ? 'at or above' : 'at or below'} ${usd(m.threshold_price_usd)} when the market closes?`
			: m.question;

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
			markets = await fetchMarkets(connection(), PROGRAM_ID);
		} catch (e) {
			marketsError = friendlyError(e);
		}
	}
	onMount(loadMarkets);

	/** Open markets with the biggest pools first, then the newest of the rest. */
	const featured = $derived.by(() => {
		if (!markets) return [];
		const now = clock.now;
		const open = markets.filter((m) => marketStatus(m, now) === 'open').sort((a, b) => pool(b) - pool(a));
		const rest = markets.filter((m) => marketStatus(m, now) !== 'open');
		return [...open, ...rest].slice(0, 3);
	});

	const STEPS = [
		{ id: 'paste', title: 'Paste a call', body: 'Drop in any post from X that makes a price call on a supported coin.' },
		{ id: 'create', title: 'Create the market', body: 'The AI finds the call and writes a YES/NO question. One wallet signature puts it on Solana.' },
		{ id: 'bet', title: 'Bet YES or NO', body: 'Back the caller or fade them with test USDC. The odds move with every bet.' },
		{ id: 'settle', title: 'Settle and claim', body: 'At the close, the market settles on the CoinGecko price. Winners split the whole pool.' }
	];
</script>

<svelte:head>
	<title>Conviction Markets · Bet on trading calls from X</title>
</svelte:head>

<!-- ================= Hero ================= -->
<section class="hero texture on-orange">
	<div class="wrap hero-grid">
		<div class="hero-copy">
			<h1 class="display hero-title">Call it.<br />Bet on it.</h1>
			<p class="lede hero-lede">
				Paste a trading call from X. We turn it into a YES/NO market on Solana. Bet test USDC, and the market settles on the real price.
			</p>
		</div>

		<figure class="post-card" aria-label="Example: a post becomes a market">
			<div class="post">
				<div class="who">
					<span class="avatar" aria-hidden="true">SC</span>
					<span>
						<span class="name">Sol Chad</span>
						<span class="handle">@solchad_example</span>
					</span>
				</div>
				<blockquote>Loaded up on SOL under 140. $300 by end of March, not selling a single one.</blockquote>
			</div>
			<div class="post-market">
				<p class="label">Becomes a market</p>
				<p class="display q">SOL ▲ $300 by Mar 31?</p>
				<div class="mini-bar" aria-hidden="true"><span style:flex-grow="64"></span><span style:flex-grow="36"></span></div>
				<p class="mini-odds num"><span>YES 64%</span><span>NO 36%</span></p>
			</div>
			<figcaption class="visually-hidden">Example market: SOL at or above $300 by March 31. YES 64%, NO 36%.</figcaption>
		</figure>
	</div>

	<div class="hero-foot">
		<nav class="tab" aria-label="Get started">
			<a href="#paste" class="tab-link current">Paste a call <Icon name="arrow-right" size={18} /></a>
			<a href="/markets" class="tab-link">Browse markets <Icon name="arrow-right" size={18} /></a>
			<a href="/how-it-works" class="tab-link">Read the rules <Icon name="arrow-right" size={18} /></a>
		</nav>
		<p class="display tagline">Settled on<br />the real price</p>
	</div>
</section>

<!-- ================= Paste ================= -->
<section id="paste" class="section paste">
	<div class="wrap paste-grid">
		<div class="paste-intro">
			<p class="ghost display" aria-hidden="true">Call</p>
			<h2 class="display display-md">Turn a post<br />into a <span class="accent">market</span></h2>

			<ol class="steps" aria-label="Progress">
				{#each ['Paste the post', 'We find the call', 'Create the market'] as label, i (label)}
					{@const n = i + 1}
					<li class:active={step === n} class:done={step > n} aria-current={step === n ? 'step' : undefined}>
						<span class="step-mark" aria-hidden="true">{step > n ? '✓' : n}</span>
						<span class="step-text">
							<span class="label">{label}</span>
							{#if step === n}
								<span class="step-body">
									{#if n === 1}Paste the whole post. A link is optional but adds the caller to the scoreboard.
									{:else if n === 2}Reading the post and checking live prices…
									{:else}Pick a call below and sign once to put it on-chain.{/if}
								</span>
							{/if}
						</span>
					</li>
				{/each}
			</ol>
		</div>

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
						{:else}Found {marketCount === 1 ? 'a call' : `${marketCount} calls`} you can bet on{/if}
					</h2>
					{#if marketCount > 0}
						<label class="switch">
							<input type="checkbox" role="switch" bind:checked={demo} />
							<span class="track" aria-hidden="true"></span>
							<span>
								<span class="switch-label">Demo mode</span>
								<span class="hint">Closes 5 minutes after you create it, so you can settle and claim live.</span>
							</span>
						</label>
					{/if}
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
									<div><dt>Closes</dt><dd>{demo ? '5 min after creation' : dateTime(m.expiry_ts)}</dd></div>
									{#if m.defaults_used.length}
										<div class="wide"><dt>We filled in</dt><dd>{m.defaults_used.join(', ')}</dd></div>
									{/if}
								</dl>
								<button class="btn btn-ink btn-block" onclick={() => create(m, i)} disabled={creating !== null}>
									{#if creating === i}Confirm in your wallet…{:else}Create market <Icon name="arrow-right" size={18} />{/if}
								</button>
								{#if createErrors[i] === 'wallet'}
									<Notice title="Connect a wallet to create this market">
										Creating a market costs a tiny amount of devnet SOL.
										{#snippet actions()}
											<button class="btn btn-ink btn-sm" onclick={() => wallet.openPicker()}>Connect wallet</button>
										{/snippet}
									</Notice>
								{:else if createErrors[i]}
									<Notice title="Unable to create the market">{createErrors[i]}</Notice>
								{/if}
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
	</div>
</section>

<!-- ================= Live markets ================= -->
<section class="section live texture-dark on-dark" aria-labelledby="live-title">
	<div class="wrap">
		<div class="split-head">
			<h2 id="live-title" class="display display-md">Live<br />markets</h2>
			<div class="split-copy">
				<p>
					Every market closes on the date in the call, then settles on the CoinGecko price.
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
				<p>Paste a call above and create the first one.</p>
				<a class="btn btn-cream btn-sm" href="#paste">Paste a call</a>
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
			<h2 id="how-title" class="display display-md">From post to payout<br />in <span class="accent">four steps.</span></h2>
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
</style>
