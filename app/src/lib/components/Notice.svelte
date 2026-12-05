<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		tone = 'error',
		title,
		children,
		actions
	}: { tone?: 'error' | 'success' | 'info'; title?: string; children?: Snippet; actions?: Snippet } = $props();
</script>

<!-- Errors interrupt (alert); success and info wait their turn (status). -->
<div class="notice {tone}" role={tone === 'error' ? 'alert' : 'status'}>
	<span class="icon" aria-hidden="true">
		<Icon name={tone === 'success' ? 'check' : tone === 'error' ? 'close' : 'spark'} size={16} />
	</span>
	<div class="body">
		{#if title}<p class="title">{title}</p>{/if}
		{#if children}<div class="text">{@render children()}</div>{/if}
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
</div>

<style>
	.notice {
		display: flex;
		gap: var(--s3);
		padding: var(--s4);
		border-radius: var(--r-md);
		font-size: 15px;
		line-height: 1.5;
		text-align: start;
	}
	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		color: #fff;
	}
	.error {
		background: var(--no-soft);
		color: #5c1708;
	}
	.error .icon {
		background: var(--no);
	}
	.success {
		background: var(--yes-soft);
		color: #0f3d24;
	}
	.success .icon {
		background: var(--yes);
	}
	.info {
		background: var(--cream-2);
		color: var(--ink);
	}
	.info .icon {
		background: var(--ink);
		color: var(--yellow);
	}
	.body {
		display: grid;
		gap: var(--s1);
		min-width: 0;
		padding-top: 3px;
	}
	.title {
		font-weight: 700;
	}
	.text {
		overflow-wrap: anywhere;
	}
	.text :global(a) {
		font-weight: 600;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s3);
		margin-top: var(--s2);
	}
</style>
