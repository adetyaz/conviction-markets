<script lang="ts">
	import PageHero from '../../lib/components/PageHero.svelte';
	import Icon from '../../lib/components/Icon.svelte';

	const STEPS = [
		{
			id: 'paste',
			title: 'Make or fade a call',
			body: 'Make your own call: pick a coin, up or down, a target price and a close date. Or fade someone else’s: paste their post from X, and an AI model pulls out the coin, direction, target and deadline. When a post leaves out a target or deadline, we fill one in and say which.'
		},
		{
			id: 'create',
			title: 'Stake on it',
			body: 'Opening a market costs a stake. Make a call and your stake backs it; fade a call and your stake goes against it. One wallet signature opens the market on Solana devnet with your money already in it.'
		},
		{
			id: 'bet',
			title: 'Others back or fade',
			body: 'Share the market to X. Anyone can back the call (it comes true) or fade it (it doesn’t). The odds are each side’s share of the pool, so they move with every bet.'
		},
		{
			id: 'settle',
			title: 'Settle and claim',
			body: 'Once the market closes, anyone can press Settle. Winners then claim their payout from the market page or from My bets. Every settled call counts toward the caller’s record on the scoreboard.'
		}
	];

	const FAQ = [
		{
			q: 'Which coins can I make calls on?',
			a: 'SOL, BTC, ETH, JUP, BONK and WIF. Calls on other coins are listed with the reason we skipped them.'
		},
		{
			q: 'What counts as a call?',
			a: 'A post that names a coin and a direction, ideally with a target price and a deadline. Market recaps and vague vibes don’t count.'
		},
		{
			q: 'What is demo mode?',
			a: 'Demo mode closes the market 5 minutes after you open it instead of on the call’s date, so you can bet, settle and claim in one sitting.'
		},
		{
			q: 'Why do I have to stake to open a market?',
			a: 'So every call costs something. A caller who is sure should put money behind it, and a fader who thinks they’re wrong should too. It also means no market starts empty.'
		},
		{
			q: 'Why did my transaction fail?',
			a: 'Most often: the wallet is on mainnet instead of devnet, it has no devnet SOL for fees, or betting closed while you were signing. The error message says which.'
		}
	];
</script>

<svelte:head><title>How it works · PutUp</title></svelte:head>

<PageHero kicker="The rules, in plain words">
	{#snippet title()}How it<br />works{/snippet}
	<nav class="toc" aria-label="On this page">
		<a href="#steps">Four steps</a>
		<a href="#settlement">Settlement</a>
		<a href="#payouts">Payouts</a>
		<a href="#test-money">Test money</a>
		<a href="#faq">Questions</a>
	</nav>
</PageHero>

<section id="steps" class="section wrap" aria-labelledby="steps-title">
	<h2 id="steps-title" class="display display-md">From post<br />to <span class="accent">payout</span></h2>
	<ol class="steps">
		{#each STEPS as s, i (s.id)}
			<li id={s.id} class="step" class:feature={i === 2}>
				<span class="n display num" aria-hidden="true">0{i + 1}</span>
				<h3 class="label step-title">{s.title}</h3>
				<p>{s.body}</p>
			</li>
		{/each}
	</ol>
</section>

<section id="settlement" class="section texture-dark on-dark settlement" aria-labelledby="settlement-title">
	<div class="wrap split">
		<div>
			<p class="label tag">Read this first</p>
			<h2 id="settlement-title" class="display display-md">Settlement isn’t<br />trustless <span class="hot">yet</span></h2>
		</div>
		<div class="copy">
			<p>
				A single admin key signs every result. It uses CoinGecko’s price nearest the close time, or the live price when the market is
				settled within 15 minutes of closing.
			</p>
			<p>
				The program only accepts a result from that key, and only after the close. The key picks the result; it can’t withdraw
				anyone’s stake.
			</p>
			<p class="next"><Icon name="spark" size={16} /> Next: verify the price on-chain with a Pyth oracle so no one has to trust the key.</p>
		</div>
	</div>
</section>

<section id="payouts" class="section wrap split" aria-labelledby="payouts-title">
	<div>
		<h2 id="payouts-title" class="display display-md">Winners split<br />the <span class="accent">pool</span></h2>
		<ul class="rules">
			<li>Payouts are parimutuel: every winning bet gets a share of the whole pool in proportion to its stake.</li>
			<li>There are no fees.</li>
			<li>If nobody bet on the winning side, every bet is refunded.</li>
		</ul>
	</div>

	<figure class="example card">
		<figcaption class="label">Worked example</figcaption>
		<dl>
			<div><dt>Back pool</dt><dd class="num">300 tUSDC</dd></div>
			<div><dt>Fade pool</dt><dd class="num">100 tUSDC</dd></div>
			<div><dt>Total</dt><dd class="num">400 tUSDC</dd></div>
			<div><dt>Your bet</dt><dd class="num">30 on Back</dd></div>
		</dl>
		<p class="math num">30 × 400 ÷ 300 = <strong>40 tUSDC</strong></p>
		<p class="hint">The call comes true, so you get your 30 back plus 10 from the faders.</p>
	</figure>
</section>

<section id="test-money" class="section wrap test" aria-labelledby="test-title">
	<div class="card-orange texture on-orange">
		<h2 id="test-title" class="display display-md">It’s all<br />test money</h2>
		<div class="copy">
			<p>Everything runs on Solana devnet. Test USDC (tUSDC) is a token minted for this demo. It has no value.</p>
			<p>Get 100 tUSDC at a time from the wallet menu, once a minute. You also need a little devnet SOL for transaction fees.</p>
			<a class="btn btn-ink" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
				Get devnet SOL <Icon name="arrow-up-right" size={16} />
			</a>
		</div>
	</div>
</section>

<section id="faq" class="section wrap" aria-labelledby="faq-title">
	<h2 id="faq-title" class="display display-md">Questions</h2>
	<div class="faq">
		{#each FAQ as f (f.q)}
			<details>
				<summary>
					<span>{f.q}</span>
					<span class="plus" aria-hidden="true"></span>
				</summary>
				<p>{f.a}</p>
			</details>
		{/each}
	</div>
	<div class="cta">
		<a class="btn btn-ink" href="/#start">Make a call <Icon name="arrow-right" size={18} /></a>
		<a class="btn btn-outline" href="/markets">Browse markets</a>
	</div>
</section>

<style>
	.toc {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s2);
		margin-top: var(--s2);
	}
	.toc a {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		padding: 0 var(--s4);
		border-radius: 999px;
		background: var(--cream);
		color: var(--ink);
		font-family: var(--font-label);
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		text-decoration: none;
	}
	.toc a:hover {
		background: #fff;
	}

	.steps {
		list-style: none;
		margin: var(--s7) 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
		gap: var(--s4);
	}
	.step {
		display: grid;
		align-content: start;
		gap: var(--s3);
		padding: var(--s6);
		border-radius: var(--r-xl);
		background: #fffaf0;
		box-shadow: var(--shadow);
		scroll-margin-top: var(--s5);
	}
	.step:target {
		box-shadow: inset 0 0 0 3px var(--orange), var(--shadow);
	}
	.step.feature {
		background: var(--ink);
		color: var(--cream);
	}
	.n {
		font-size: 56px;
		line-height: 1;
		color: var(--orange);
	}
	.step-title {
		font-size: 24px;
	}

	.split {
		display: grid;
		gap: var(--s6);
	}
	@media (min-width: 900px) {
		.split {
			grid-template-columns: 1fr 1fr;
			align-items: start;
		}
	}
	.settlement {
		color: var(--cream);
	}
	.tag {
		color: var(--yellow);
		margin-bottom: var(--s3);
	}
	.hot {
		color: var(--orange-hot);
	}
	.copy {
		display: grid;
		gap: var(--s4);
		justify-items: start;
		max-width: 56ch;
	}
	.next {
		display: flex;
		gap: var(--s2);
		align-items: flex-start;
		padding: var(--s4);
		border-radius: var(--r-md);
		background: rgb(255 243 214 / 0.08);
		color: var(--yellow);
	}
	.next :global(svg) {
		margin-top: 4px;
	}

	.rules {
		margin: var(--s5) 0 0;
		padding-inline-start: 1.2em;
		display: grid;
		gap: var(--s2);
		max-width: 52ch;
	}
	.rules li::marker {
		color: var(--orange);
	}
	.example {
		margin: 0;
		display: grid;
		gap: var(--s4);
		padding: var(--s6);
		border-radius: var(--r-xl);
	}
	.example dl {
		margin: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--s3);
	}
	.example dt {
		font-size: 14px;
		color: var(--ink-soft);
	}
	.example dd {
		margin: 0;
		font-weight: 700;
		font-size: 18px;
	}
	.math {
		padding: var(--s4);
		border-radius: var(--r-md);
		background: var(--yellow);
		font-size: 20px;
		font-weight: 600;
	}

	.test {
		padding-top: 0;
	}
	.card-orange {
		display: grid;
		gap: var(--s5);
		padding: clamp(var(--s6), 5vw, var(--s8));
		border-radius: var(--r-xl);
		color: var(--ink);
	}
	@media (min-width: 900px) {
		.card-orange {
			grid-template-columns: 1fr 1fr;
			align-items: center;
		}
	}
	.card-orange h2 {
		color: var(--cream);
	}

	.faq {
		margin-top: var(--s6);
		border-top: 1px solid var(--line);
	}
	details {
		border-bottom: 1px solid var(--line);
	}
	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s4);
		min-height: 64px;
		padding-block: var(--s4);
		font-weight: 600;
		font-size: 18px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.plus {
		position: relative;
		flex: none;
		width: 20px;
		height: 20px;
		color: var(--orange);
	}
	.plus::before,
	.plus::after {
		content: '';
		position: absolute;
		inset: 9px 0 auto;
		height: 2px;
		background: currentColor;
		transition: rotate 200ms var(--ease);
	}
	.plus::after {
		rotate: 90deg;
	}
	details[open] .plus::after {
		rotate: 0deg;
	}
	details p {
		padding-bottom: var(--s5);
		max-width: 64ch;
	}
	.cta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s3);
		margin-top: var(--s7);
	}
</style>
