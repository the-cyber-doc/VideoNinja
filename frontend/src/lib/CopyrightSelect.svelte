<script lang="ts">
	// The copyright a video or a book falls under (required): its name with an (i) tip
	// explaining each choice, then the select, empty until one is chosen. Shared by the
	// upload page (a video, a mass import, a book), the Videos page and a book's page. A note
	// warns when the user's groups do not give access to the chosen one (`entitled`): what is
	// saved under it is hidden from them afterwards (still allowed: uploaders upload for others).
	import Required from './Required.svelte';
	import type { Copyright } from './api/types';
	import { t } from './i18n.svelte';
	import InfoTip from './InfoTip.svelte';

	let {
		copyrights,
		value = $bindable(),
		disabled = false
	}: {
		/** Every choice, in order (/api/copyrights). */
		copyrights: Copyright[];
		/** The chosen copyright's ID; null: none yet. */
		value: string | null;
		disabled?: boolean;
	} = $props();
	const id = $props.id();
	const hidden = $derived(copyrights.find((c) => c.id === value)?.entitled === false);
</script>

<div class="copyright">
	<span class="name">
		<label for="{id}-select"><Required>{t('copyright.label')}</Required></label>
		<InfoTip name={t('copyright.label')}>
			<dl>
				{#each copyrights as copyright (copyright.id)}
					<dt>{copyright.name}</dt>
					<dd>{copyright.description}</dd>
				{/each}
			</dl>
		</InfoTip>
	</span>
	<select
		id="{id}-select"
		required
		{disabled}
		value={value ?? ''}
		onchange={(e) => (value = e.currentTarget.value || null)}
	>
		<option value="" disabled>{t('copyright.choose')}</option>
		{#each copyrights as copyright (copyright.id)}
			<option value={copyright.id}>{copyright.name}</option>
		{/each}
	</select>
	{#if hidden}
		<p class="not-entitled" role="status">{t('copyright.not_entitled')}</p>
	{/if}
</div>

<style>
	.copyright {
		display: grid;
		gap: var(--space-1);
	}
	.name {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-label);
		color: var(--muted);
	}
	select {
		max-width: 24rem;
	}
	.not-entitled {
		max-width: 24rem;
		margin: 0;
		font-size: var(--text-sm);
		color: var(--error);
	}
</style>
