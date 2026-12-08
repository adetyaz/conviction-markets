<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import WalletButton from '../lib/components/WalletButton.svelte';
	import WalletPicker from '../lib/components/WalletPicker.svelte';
	import Icon from '../lib/components/Icon.svelte';
	import { wallet } from '../lib/wallet.svelte';
	import { missingConfig } from '../lib/solana';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	onMount(() => wallet.init());

	const NAV = [
		{ href: '/', label: 'Make a call' },
		{ href: '/markets', label: 'Markets' },
		{ href: '/callers', label: 'Callers' },
		{ href: '/portfolio', label: 'My bets' },
		{ href: '/how-it-works', label: 'How it works' }
	];
	const isCurrent = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
</script>

<svelte:head>
	<title>PutUp · Put your money where your mouth is</title>
	<meta name="description" content="Stake on your call. Back it or fade it. Prediction markets on Solana devnet." />
	{#if !page.data.og}
		<meta property="og:site_name" content="PutUp" />
		<meta property="og:title" content="PutUp: put your money where your mouth is" />
		<meta property="og:description" content="Stake on your call. Back it or fade it. On Solana." />
		<meta property="og:image" content="{page.url.origin}/brand/og-image.png" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:image" content="{page.url.origin}/brand/og-image.png" />
	{/if}
</svelte:head>

<a class="skip btn btn-ink btn-sm" href="#main">Skip to content</a>

{#if missingConfig.length}
	<div class="config-bar" role="status">
		<div class="wrap">
			On-chain features are off until you set <strong>{missingConfig.join(', ')}</strong> in <code>.env</code>. See the README.
		</div>
	</div>
{/if}

<div class="frame">
	<header class="site-header on-orange">
		<div class="wrap bar">
			<a href="/" class="logo" aria-label="PutUp home">
				<img class="lockup" src="/brand/putup-lockup-horizontal-on-orange.svg" alt="PutUp" width="123" height="36" />
				<img class="mark" src="/brand/putup-mark-cream.svg" alt="PutUp" width="26" height="32" />
				<span class="chip chip-ink devnet">Devnet</span>
			</a>
			<nav aria-label="Main">
				<ul>
					{#each NAV as item (item.href)}
						<li>
							<a href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}>{item.label}</a>
						</li>
					{/each}
				</ul>
			</nav>
			<div class="wallet"><WalletButton /></div>
		</div>
	</header>

	<main id="main">{@render children()}</main>
</div>

<footer class="site-footer texture-dark on-dark">
	<div class="wrap">
		<div class="sign">
			<p class="display display-lg">Every call<br />gets settled.</p>
			<span class="spark"><Icon name="spark" size={88} /></span>
		</div>

		<div class="cols">
			<nav aria-label="Footer">
				<p class="label col-title">Explore</p>
				<ul>
					{#each NAV as item (item.href)}
						<li><a href={item.href}>{item.label}</a></li>
					{/each}
				</ul>
			</nav>

			<div class="stats">
				<div>
					<p class="label col-title">Solana RPC</p>
					<p class="stat">
						<span class="dot" class:ok={data.rpc.ok} aria-hidden="true"></span>
						{data.rpc.ok ? 'Connected' : 'Unreachable'}
					</p>
					{#if !data.rpc.ok}<p class="small">{data.rpc.error}</p>{/if}
				</div>
				<div>
					<p class="label col-title">Current slot</p>
					<p class="display stat-num num">{data.rpc.ok ? data.rpc.slot.toLocaleString('en-US') : '—'}</p>
				</div>
			</div>
		</div>

		<div class="fine">
			<p>Devnet only. Test USDC has no real value.</p>
			<p>Settlement is signed by an admin key using CoinGecko prices. <a class="link" href="/how-it-works#settlement">How settlement works</a></p>
			<p>RPC by OrbitFlare.</p>
		</div>
	</div>
</footer>

<WalletPicker />

<style>
	:global(:root) {
		--header-h: 88px;
	}
	@media (max-width: 899px) {
		:global(:root) {
			--header-h: 128px;
		}
	}

	.skip {
		position: absolute;
		top: var(--s3);
		left: var(--s3);
		z-index: 50;
		translate: 0 -200%;
	}
	.skip:focus-visible {
		translate: 0 0;
	}

	.config-bar {
		background: var(--ink);
		color: var(--yellow);
		font-size: 14px;
		padding-block: var(--s3);
	}
	.config-bar code {
		color: var(--cream);
	}

	.frame {
		position: relative;
	}

	/* ---------- Header: floats over each page's orange hero ---------- */
	.site-header {
		position: absolute;
		inset-inline: 0;
		top: 0;
		z-index: 20;
		color: var(--cream);
	}
	.bar {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: var(--s4) var(--s5);
		min-height: var(--header-h);
		padding-block: var(--s4);
	}
	.logo {
		display: inline-flex;
		align-items: center;
		gap: var(--s2);
		text-decoration: none;
	}
	.logo img {
		display: block;
		width: auto;
	}
	.logo .lockup {
		height: 36px;
	}
	.logo .mark {
		display: none;
		height: 32px;
	}
	@media (max-width: 379px) {
		.logo .lockup {
			display: none;
		}
		.logo .mark {
			display: block;
		}
	}
	.devnet {
		min-height: 22px;
		font-size: 12px;
	}
	nav[aria-label='Main'] ul {
		display: flex;
		justify-content: center;
		gap: var(--s1);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	nav[aria-label='Main'] a {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		padding-inline: var(--s3);
		border-radius: 999px;
		font-size: 15px;
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		transition: background-color 150ms var(--ease);
	}
	nav[aria-label='Main'] a:hover {
		background: rgb(36 26 12 / 0.16);
	}
	nav[aria-label='Main'] a[aria-current='page'] {
		background: var(--ink);
		color: var(--cream);
	}
	@media (max-width: 899px) {
		.bar {
			grid-template-columns: minmax(0, 1fr) auto;
			padding-bottom: var(--s2);
		}
		nav[aria-label='Main'] {
			grid-column: 1 / -1;
			grid-row: 2;
			margin-inline: calc(var(--gutter) * -1);
			overflow-x: auto;
			scrollbar-width: none;
		}
		nav[aria-label='Main'] ul {
			justify-content: flex-start;
			padding-inline: var(--gutter);
			width: max-content;
		}
	}

	/* ---------- Footer ---------- */
	.site-footer {
		color: var(--cream);
		padding-block: var(--s9) max(var(--s6), env(safe-area-inset-bottom));
	}
	.sign {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--s5);
	}
	.spark {
		color: var(--orange);
		flex: none;
	}
	@media (max-width: 640px) {
		.spark {
			display: none;
		}
	}
	.cols {
		display: grid;
		gap: var(--s7);
		margin-top: var(--s8);
		padding-top: var(--s6);
		border-top: 1px solid var(--line-on-ink);
	}
	@media (min-width: 760px) {
		.cols {
			grid-template-columns: 1fr 1.4fr;
		}
	}
	.col-title {
		color: rgb(255 243 214 / 0.64);
		margin-bottom: var(--s3);
	}
	.cols ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--s1);
	}
	.cols li a {
		display: inline-flex;
		min-height: 36px;
		align-items: center;
		text-decoration: none;
		font-weight: 500;
	}
	.cols li a:hover {
		color: var(--orange-hot);
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: var(--s6);
	}
	.stat {
		display: flex;
		align-items: center;
		gap: var(--s2);
		font-size: 20px;
		font-weight: 600;
	}
	.stat-num {
		font-size: 44px;
		line-height: 1;
		color: var(--orange-hot);
	}
	.small {
		margin-top: var(--s1);
		font-size: 13px;
		color: rgb(255 243 214 / 0.64);
		overflow-wrap: anywhere;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: #e2583a;
	}
	.dot.ok {
		background: #3fae6e;
	}
	.fine {
		display: grid;
		gap: var(--s1);
		margin-top: var(--s8);
		font-size: 14px;
		color: rgb(255 243 214 / 0.7);
	}
</style>
