<script lang="ts" generics="Id extends string | number">
	// A field choosing any number of entries: a button showing the chosen names, opening a list of
	// checkboxes. The choice is handed over (`onclose`) once the list closes (a click outside, Escape,
	// the focus leaving it, or the button again), only when it changed. A mouse over the field or
	// the keyboard's focus on it shows every chosen name in a tooltip (the field may cut them).
	// The list and the tooltip are popovers (the top layer: a table's scroller never cuts them),
	// placed under the field (above without room) inside the viewport ($lib/tip.ts).
	import Icon from './Icon.svelte';
	import { namesOf, sameIds, toggledId, type Choice } from './multiselect';
	import { placeTip } from './tip';

	let {
		label,
		choices,
		chosen,
		empty,
		disabled = false,
		onclose
	}: {
		/** The field's accessible name, e.g. "Groups of kenji". */
		label: string;
		choices: Choice<Id>[];
		chosen: Id[];
		/** Shown when nothing is chosen. */
		empty: string;
		disabled?: boolean;
		/** The new choice, when it differs from `chosen`. */
		onclose: (chosen: Id[]) => void;
	} = $props();

	const id = $props.id();
	let open = $state(false);
	let draft = $state<Id[]>([]);
	let root = $state<HTMLElement>();
	let button = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();
	let tip = $state<HTMLElement>();
	let tipShown = $state(false);
	const shown = $derived(open ? draft : chosen);
	const names = $derived(namesOf(choices, shown));
	const GAP = 4; // px, from the field and the viewport's edges

	/** The popover shown (or hidden) and placed under the field. */
	function show(popover: HTMLElement | undefined, visible: boolean) {
		if (!popover || !button) return;
		if (!visible) {
			if (popover.matches(':popover-open')) popover.hidePopover();
			return;
		}
		if (!popover.matches(':popover-open')) popover.showPopover();
		const box = button.getBoundingClientRect();
		popover.style.minWidth = popover === list ? `${box.width}px` : '';
		const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
		const { left, top } = placeTip(box, popover.getBoundingClientRect(), viewport, GAP);
		popover.style.left = `${left}px`;
		popover.style.top = `${top}px`;
	}

	$effect(() => show(list, open));
	$effect(() => show(tip, tipShown && !open));

	function toggleOpen() {
		if (open) close();
		else {
			draft = [...chosen];
			tipShown = false;
			open = true;
		}
	}

	function close(focus = false) {
		if (!open) return;
		open = false;
		if (focus) button?.focus();
		if (!sameIds(draft, chosen)) onclose(draft);
	}

	function onWindowClick(e: MouseEvent) {
		if (open && root && !root.contains(e.target as Node)) close();
	}

	function onFocusOut(e: FocusEvent) {
		if (root && !root.contains(e.relatedTarget as Node | null)) close();
	}
</script>

<svelte:window onclick={onWindowClick} onscrollcapture={() => open && show(list, true)} onresize={() => close()} />

<!-- svelte-ignore a11y_no_static_element_interactions: the keys of the list's own controls -->
<div
	class="multi-select"
	bind:this={root}
	onfocusout={onFocusOut}
	onpointerenter={(e) => e.pointerType === 'mouse' && (tipShown = true)}
	onpointerleave={() => (tipShown = false)}
	onkeydown={(e) => {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			close(true);
		}
	}}
>
	<button
		type="button"
		class="field"
		bind:this={button}
		aria-label={label}
		aria-haspopup="true"
		aria-expanded={open}
		aria-controls="{id}-list"
		aria-describedby="{id}-tip"
		{disabled}
		onclick={toggleOpen}
		onfocus={(e) => e.currentTarget.matches(':focus-visible') && (tipShown = true)}
		onblur={() => (tipShown = false)}
	>
		<span class="names" class:empty={!names.length}>{names.length ? names.join(', ') : empty}</span>
		<Icon name="chevron-down" size={16} />
	</button>
	<span id="{id}-tip" class="tip" role="tooltip" popover="manual" bind:this={tip}>
		{names.length ? names.join(', ') : empty}
	</span>
	<div id="{id}-list" class="list" role="group" aria-label={label} popover="manual" bind:this={list}>
		{#if open}
			{#each choices as choice (choice.id)}
				<label>
					<input
						type="checkbox"
						checked={draft.includes(choice.id)}
						onchange={() => (draft = toggledId(draft, choice.id))}
					/>
					{choice.name}
				</label>
			{/each}
		{/if}
	</div>
</div>

<style>
	.multi-select {
		position: relative;
		min-width: 9rem;
	}
	.field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		width: 100%;
		min-height: var(--control-height);
		padding: 0 var(--space-3);
		font: inherit;
		font-weight: normal;
		color: var(--text);
		text-align: left;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.names {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.names.empty {
		color: var(--muted);
	}
	.tip,
	.list {
		position: fixed;
		inset: auto;
		margin: 0;
	}
	.tip {
		max-width: 20rem;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow-menu);
		pointer-events: none;
	}
	.list:popover-open {
		display: grid;
	}
	.list {
		padding: var(--space-1);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-menu);
	}
	.list label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		white-space: nowrap;
		cursor: pointer;
	}
	.list label:hover {
		background: var(--bg);
	}
</style>
