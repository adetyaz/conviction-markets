<script lang="ts">
	import { countdown, STATUS_LABEL, type MarketStatus } from '../format';

	let { status, secondsLeft = 0 }: { status: MarketStatus; secondsLeft?: number } = $props();
</script>

{#if status === 'open'}
	<span class="chip chip-outline num">Closes in {countdown(secondsLeft)}</span>
{:else if status === 'closed'}
	<span class="chip chip-yellow">Awaiting settlement</span>
{:else if status === 'yes'}
	<span class="chip chip-yes">YES won</span>
{:else if status === 'no'}
	<span class="chip chip-no">NO won</span>
{:else}
	<span class="chip chip-cream chip-outline">{STATUS_LABEL.void}</span>
{/if}
