<script lang="ts">
	import { wallet } from '../wallet.svelte';
	import { friendlyError } from '../errors';
	import { amount } from '../format';
	import { explorerAddress } from '../solana';
	import Icon from './Icon.svelte';
	import Notice from './Notice.svelte';

	let menu = $state<HTMLElement>();
	let busy = $state(false);
	let note = $state<{ tone: 'success' | 'error'; text: string } | null>(null);
	let copied = $state(false);

	async function faucet() {
		busy = true;
		note = null;
		try {
			const n = await wallet.faucet();
			note = { tone: 'success', text: `Added ${n} test USDC to your wallet.` };
		} catch (e) {
			note = { tone: 'error', text: friendlyError(e) };
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (!wallet.account) return;
		await navigator.clipboard.writeText(wallet.account.address);
		copied = true;
		setTimeout(() => (copied = false), 1600);
	}

	async function disconnect() {
		menu?.hidePopover();
		await wallet.disconnect();
	}
</script>

{#if wallet.account}
	<button class="btn btn-cream btn-sm account" popovertarget="wallet-menu">
		<span class="num">{wallet.usdc == null ? '…' : amount(wallet.usdc)} tUSDC</span>
		<span class="sep" aria-hidden="true"></span>
		<span class="addr">{wallet.short}</span>
	</button>

	<div id="wallet-menu" popover="auto" bind:this={menu} class="menu" ontoggle={() => (note = null)}>
		<div class="balance">
			<p class="label muted">Test USDC balance</p>
			<p class="display big num">{wallet.usdc == null ? '…' : amount(wallet.usdc)}</p>
		</div>

		<button class="btn btn-ink btn-block" onclick={faucet} disabled={busy}>
			{busy ? 'Sending 100 tUSDC…' : 'Get 100 test USDC'}
		</button>
		{#if note}<Notice tone={note.tone}>{note.text}</Notice>{/if}

		<div class="addr-row">
			<code>{wallet.short}</code>
			<button class="icon-btn" onclick={copy} aria-label="Copy wallet address">
				<Icon name={copied ? 'check' : 'copy'} size={18} />
			</button>
			<span class="visually-hidden" role="status">{copied ? 'Address copied' : ''}</span>
		</div>

		<nav class="links" aria-label="Wallet">
			<a href="/portfolio" onclick={() => menu?.hidePopover()}>My bets <Icon name="arrow-right" size={16} /></a>
			<a href={explorerAddress(wallet.account.address)} target="_blank" rel="noreferrer">
				View on explorer <Icon name="arrow-up-right" size={16} />
			</a>
		</nav>

		<button class="btn btn-outline btn-sm btn-block" onclick={disconnect}>Disconnect {wallet.wallet?.name ?? ''}</button>
	</div>
{:else}
	<button class="btn btn-cream btn-sm" onclick={() => wallet.openPicker()} aria-label="Connect wallet">
		<Icon name="wallet" size={18} /> Connect<span class="wide"> wallet</span>
	</button>
{/if}

<style>
	.account {
		gap: var(--s3);
		text-transform: none;
	}
	.sep {
		width: 2px;
		height: 18px;
		background: var(--line);
	}
	.addr {
		font-family: var(--font-body);
		font-weight: 600;
		font-size: 14px;
		letter-spacing: 0;
	}
	@media (max-width: 480px) {
		.addr,
		.sep,
		.wide {
			display: none;
		}
	}
	.menu {
		position: fixed;
		inset: auto;
		top: calc(var(--header-h) - 8px);
		right: max(var(--gutter), env(safe-area-inset-right));
		width: min(340px, calc(100vw - 32px));
		margin: 0;
		padding: var(--s5);
		border: none;
		border-radius: var(--r-xl);
		background: var(--cream);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
	}
	.menu:popover-open {
		display: grid;
		gap: var(--s4);
	}
	.balance {
		display: grid;
		gap: var(--s1);
	}
	.big {
		font-size: 56px;
		line-height: 1;
	}
	.addr-row {
		display: flex;
		align-items: center;
		gap: var(--s2);
		padding: var(--s1) var(--s1) var(--s1) var(--s3);
		border-radius: var(--r-sm);
		background: var(--cream-2);
	}
	code {
		flex: 1;
		font-size: 14px;
	}
	.icon-btn {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: none;
		border-radius: 8px;
		background: transparent;
		cursor: pointer;
	}
	.icon-btn:hover {
		background: var(--cream-3);
	}
	.links {
		display: grid;
	}
	.links a {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
		border-bottom: 1px solid var(--line);
		font-weight: 600;
		text-decoration: none;
	}
	.links a:hover {
		color: var(--orange);
	}
</style>
