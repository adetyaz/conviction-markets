<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		code,
		title,
		children,
		actions,
		detail
	}: { code: string; title: string; children: Snippet; actions: Snippet; detail?: string } = $props();
</script>

<!-- Full-page error: used by +error.svelte and by pages whose data turned out missing. -->
<section class="error texture on-orange">
	<div class="wrap inner">
		<p class="code display" aria-hidden="true">{code}</p>
		<div class="copy">
			<p class="label kicker"><Icon name="spark" size={14} /> Error {code}</p>
			<h1 class="display display-md">{title}</h1>
			<div class="lede">{@render children()}</div>
			<div class="actions">{@render actions()}</div>
			{#if detail}
				<details>
					<summary>Technical details</summary>
					<code>{detail}</code>
				</details>
			{/if}
		</div>
	</div>
</section>

<style>
	.error {
		color: var(--ink);
		padding-top: calc(var(--header-h) + var(--s7));
		padding-bottom: var(--s9);
		min-height: min(860px, 100svh);
		display: grid;
		align-items: center;
	}
	.inner {
		display: grid;
		gap: var(--s5);
		align-items: end;
	}
	@media (min-width: 960px) {
		.inner {
			grid-template-columns: 1.1fr 1fr;
			gap: var(--s7);
		}
	}
	.code {
		color: var(--cream);
		font-size: clamp(140px, 26vw, 360px);
		line-height: 0.8;
	}
	.copy {
		display: grid;
		gap: var(--s4);
		justify-items: start;
	}
	.kicker {
		display: inline-flex;
		align-items: center;
		gap: var(--s2);
	}
	h1 {
		color: var(--cream);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s3);
		margin-top: var(--s2);
	}
	.actions :global(.btn-outline) {
		color: var(--ink);
		border-color: var(--ink);
	}
	details {
		font-size: 14px;
		max-width: 100%;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
	}
	code {
		display: block;
		margin-top: var(--s2);
		padding: var(--s3);
		border-radius: var(--r-sm);
		background: rgb(36 26 12 / 0.12);
		overflow-wrap: anywhere;
		font-size: 13px;
	}
</style>
