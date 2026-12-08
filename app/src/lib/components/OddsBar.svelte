<script lang="ts">
	let { yes, size = 'md', onDark = false }: { yes: number; size?: 'md' | 'lg'; onDark?: boolean } = $props();

	const y = $derived(Math.round(yes * 100));
	const n = $derived(100 - y);
</script>

<!-- Back (YES: the call comes true) and Fade (NO) are always written out; colour only reinforces them. -->
<div class="odds {size}" class:onDark>
	<div class="labels num" aria-hidden="true">
		<span class="y">Back {y}%</span>
		<span class="n">Fade {n}%</span>
	</div>
	<div class="bar" role="img" aria-label="Back {y}%, Fade {n}%">
		<span class="yes" style:flex-grow={Math.max(y, 2)}></span>
		<span class="no" style:flex-grow={Math.max(n, 2)}></span>
	</div>
</div>

<style>
	.odds {
		display: grid;
		gap: var(--s2);
	}
	.labels {
		display: flex;
		justify-content: space-between;
		font-family: var(--font-label);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.04em;
	}
	.lg .labels {
		font-size: 18px;
	}
	.y {
		color: var(--yes);
	}
	.n {
		color: var(--no);
	}
	.onDark .y {
		color: #7fd6a2;
	}
	.onDark .n {
		color: #ff9d85;
	}
	.bar {
		display: flex;
		gap: 3px;
		height: 10px;
	}
	.lg .bar {
		height: 16px;
	}
	.bar span {
		flex-basis: 0;
		border-radius: 999px;
		transition: flex-grow 400ms var(--ease);
	}
	.yes {
		background: var(--yes);
	}
	.no {
		background: var(--no);
	}
	.onDark .yes {
		background: #3fae6e;
	}
	.onDark .no {
		background: #e2583a;
	}
</style>
