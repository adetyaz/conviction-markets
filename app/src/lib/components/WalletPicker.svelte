<script lang="ts">
	import type { Wallet } from '@wallet-standard/base';
	import { wallet } from '../wallet.svelte';
	import { friendlyError } from '../errors';
	import Icon from './Icon.svelte';
	import Notice from './Notice.svelte';

	let dialog: HTMLDialogElement;
	let connecting = $state<string | null>(null);
	let errorMsg = $state('');

	const GET_WALLETS = [
		{ name: 'Phantom', url: 'https://phantom.com/download' },
		{ name: 'Solflare', url: 'https://solflare.com/download' },
		{ name: 'Backpack', url: 'https://backpack.app/download' }
	];

	$effect(() => {
		if (wallet.pickerOpen && !dialog.open) {
			errorMsg = '';
			dialog.showModal();
		}
		if (!wallet.pickerOpen && dialog.open) dialog.close();
	});

	async function pick(w: Wallet) {
		connecting = w.name;
		errorMsg = '';
		try {
			await wallet.connect(w);
			wallet.pickerOpen = false;
		} catch (e) {
			errorMsg = friendlyError(e);
		} finally {
			connecting = null;
		}
	}
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="picker-title"
	onclose={() => (wallet.pickerOpen = false)}
	onclick={(e) => e.target === dialog && dialog.close()}
>
	<div class="panel">
		<header>
			<h2 id="picker-title" class="display display-sm">Connect a wallet</h2>
			<button class="close" onclick={() => dialog.close()} aria-label="Close">
				<Icon name="close" />
			</button>
		</header>

		{#if wallet.available.length}
			<ul class="list">
				{#each wallet.available as w (w.name)}
					<li>
						<button class="row" onclick={() => pick(w)} disabled={!!connecting}>
							<img src={w.icon} alt="" width="32" height="32" />
							<span class="name">{w.name}</span>
							<span class="go">
								{#if connecting === w.name}Check your wallet…{:else}<Icon name="arrow-right" />{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
			<p class="hint">Switch your wallet to <strong>devnet</strong> first, or it may warn you when you sign.</p>
		{:else}
			<div class="empty">
				<p class="empty-title">No Solana wallet found in this browser</p>
				<p class="hint">Install one, refresh this page, then connect. Any Wallet Standard wallet works.</p>
				<ul class="get">
					{#each GET_WALLETS as g (g.name)}
						<li>
							<a class="btn btn-outline btn-sm" href={g.url} target="_blank" rel="noreferrer">
								Get {g.name} <Icon name="arrow-up-right" size={16} />
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if errorMsg}<Notice>{errorMsg}</Notice>{/if}
	</div>
</dialog>

<style>
	dialog {
		width: min(440px, calc(100vw - 32px));
		padding: 0;
		border: none;
		border-radius: var(--r-xl);
		background: var(--cream);
		color: var(--ink);
		box-shadow: var(--shadow-lift);
	}
	dialog::backdrop {
		background: rgb(36 26 12 / 0.6);
	}
	dialog[open] {
		animation: rise 240ms var(--ease);
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: 0 8px;
		}
	}
	.panel {
		display: grid;
		gap: var(--s4);
		padding: var(--s5);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s3);
	}
	.close {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin-inline-end: -8px;
		border: none;
		border-radius: 50%;
		background: transparent;
		cursor: pointer;
	}
	.close:hover {
		background: var(--cream-2);
	}
	.list,
	.get {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--s2);
	}
	/* 24px outer radius = 12px image radius + 12px padding */
	.row {
		display: flex;
		align-items: center;
		gap: var(--s3);
		width: 100%;
		padding: var(--s3);
		border: none;
		border-radius: var(--r-lg);
		background: #fffaf0;
		box-shadow: var(--shadow);
		cursor: pointer;
		text-align: start;
		transition: background-color 150ms var(--ease);
	}
	.row:hover:not(:disabled) {
		background: #fff;
	}
	.row:disabled {
		cursor: progress;
	}
	.row img {
		border-radius: var(--r-sm);
		outline: 1px solid oklch(0 0 0 / 0.1);
		outline-offset: -1px;
	}
	.name {
		flex: 1;
		font-weight: 600;
	}
	.go {
		font-size: 14px;
		color: var(--ink-soft);
	}
	.hint {
		font-size: 14px;
		color: var(--ink-soft);
	}
	.empty {
		display: grid;
		gap: var(--s2);
	}
	.empty-title {
		font-weight: 700;
	}
	.get {
		grid-auto-flow: row;
		margin-top: var(--s2);
	}
	.get a {
		width: 100%;
	}
</style>
