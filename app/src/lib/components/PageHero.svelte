<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		kicker,
		title,
		children,
		size = 'lg'
	}: { kicker?: Snippet | string; title: Snippet; children?: Snippet; size?: 'xl' | 'lg' | 'md' } = $props();
</script>

<!-- Every page opens on this orange band; the site header floats over its top edge. -->
<section class="hero texture on-orange">
	<div class="wrap inner">
		{#if kicker}
			<p class="label kicker">
				{#if typeof kicker === 'string'}{kicker}{:else}{@render kicker()}{/if}
			</p>
		{/if}
		<h1 class="display display-{size}">{@render title()}</h1>
		{#if children}{@render children()}{/if}
	</div>
</section>

<style>
	.hero {
		color: var(--cream);
		padding-top: calc(var(--header-h) + var(--s6));
		padding-bottom: clamp(var(--s7), 6vw, var(--s8));
	}
	.inner {
		display: grid;
		gap: var(--s4);
	}
	.kicker {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s2);
		color: var(--ink);
	}
	h1 {
		overflow-wrap: anywhere;
	}
</style>
