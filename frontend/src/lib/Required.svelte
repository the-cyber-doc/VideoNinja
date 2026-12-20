<script lang="ts">
	// A mandatory field's name followed by its marker: an asterisk whose tooltip says "Mandatory".
	// The name and the marker stay together (labels are grids: each element is a row). The asterisk
	// is drawn by CSS and hidden from assistive technologies, which announce the field's own
	// `required`: the field's name stays its label's words alone.
	import type { Snippet } from 'svelte';
	import { t } from './i18n.svelte';

	let { children }: { children: Snippet } = $props();
</script>

<span class="field-name"
	>{@render children()}<abbr class="required" title={t('common.required')} aria-hidden="true"></abbr></span
>

<style>
	.required {
		margin-inline-start: var(--space-0);
		color: var(--error);
		text-decoration: none;
		cursor: help;
	}
	.required::after {
		content: '*';
	}
</style>
