<script lang="ts">
	// A small (i) button next to a field's name; clicking it opens a tip explaining the
	// field (the `children`), over the page (a native popover: Escape or a click outside
	// closes it), under the button or above it, inside the viewport ($lib/tip.ts). Used
	// wherever a field needs an explanation: one look, one behaviour.
	import type { Snippet } from 'svelte';
	import { t } from './i18n.svelte';
	import IconButton from './IconButton.svelte';
	import { placeTip } from './tip';

	let { name, children }: { /** The field it explains (the button's label). */ name: string; children: Snippet } =
		$props();
	const id = $props.id();
	let anchor = $state<HTMLSpanElement>();
	let tip = $state<HTMLDivElement>();

	function place(event: ToggleEvent) {
		if (event.newState !== 'open' || !anchor || !tip) return;
		const gap = parseFloat(getComputedStyle(tip).getPropertyValue('--tip-gap')) || 8;
		const { left, top } = placeTip(
			anchor.getBoundingClientRect(),
			tip.getBoundingClientRect(),
			{ width: document.documentElement.clientWidth, height: window.innerHeight },
			gap
		);
		tip.style.left = `${left}px`;
		tip.style.top = `${top}px`;
	}
</script>

<span class="info-tip" bind:this={anchor}>
	<IconButton
		label={t('tip.about', { name })}
		icon="info"
		iconSize={16}
		variant="quiet"
		size="sm"
		round
		popovertarget="{id}-tip"
		aria-controls="{id}-tip"
	/>
</span>
<div id="{id}-tip" class="tip" popover="auto" role="note" bind:this={tip} ontoggle={place}>
	{@render children()}
</div>

<style>
	.info-tip {
		display: inline-flex;
		vertical-align: middle;
	}
	.tip {
		--tip-gap: 8px; /* from the button and the viewport's edges (read by place()) */
		position: fixed;
		inset: auto;
		margin: 0;
		max-width: min(24rem, calc(100vw - 2 * var(--tip-gap)));
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-sm);
		font-weight: normal;
		line-height: 1.4;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-menu);
	}
	.tip :global(:is(p, dl, dd)) {
		margin: 0;
	}
	.tip :global(dt) {
		font-weight: 600;
	}
	.tip :global(dd + dt) {
		margin-top: var(--space-2);
	}
</style>
