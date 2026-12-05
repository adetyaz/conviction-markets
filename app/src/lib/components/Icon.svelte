<script lang="ts">
	type Name = 'arrow-right' | 'arrow-up-right' | 'arrow-left' | 'spark' | 'check' | 'close' | 'copy' | 'refresh' | 'wallet';
	let { name, size = 20, label }: { name: Name; size?: number; label?: string } = $props();
</script>

<!-- One stroke weight (2px) for every icon: it sits beside bold condensed labels. -->
<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	class:flip={name === 'arrow-right' || name === 'arrow-left'}
>
	{#if name === 'arrow-right'}
		<path d="M5 12h14M13 6l6 6-6 6" />
	{:else if name === 'arrow-left'}
		<path d="M19 12H5M11 6l-6 6 6 6" />
	{:else if name === 'arrow-up-right'}
		<path d="M7 17 17 7M8 7h9v9" />
	{:else if name === 'spark'}
		<path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10Z" fill="currentColor" stroke="none" />
	{:else if name === 'check'}
		<path d="m5 12.5 4.5 4.5L19 7.5" />
	{:else if name === 'close'}
		<path d="M6 6l12 12M18 6 6 18" />
	{:else if name === 'copy'}
		<rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
	{:else if name === 'refresh'}
		<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
	{:else if name === 'wallet'}
		<path d="M4 7a2 2 0 0 1 2-2h12v4" /><rect x="4" y="7" width="16" height="13" rx="2" /><path d="M16 13.5h.01" stroke-width="3" />
	{/if}
</svg>

<style>
	svg {
		flex: none;
	}
	:global([dir='rtl']) .flip {
		transform: scaleX(-1);
	}
</style>
