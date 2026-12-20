<script lang="ts">
	// Annotating a video: player and timeline (Editor), the video's details (copyright,
	// tags, source URL, "define later" / "no technique segment"), the segment forms,
	// "all segments done", Cancel / Proceed. Used by the upload page (a local file) and the Videos page
	// (a published video); what Proceed does is the page's.
	import ErrorMessage from '../ErrorMessage.svelte';
	import { untrack, type Snippet } from 'svelte';
	import type { Catalog } from '../catalog.svelte';
	import CopyrightSelect from '../CopyrightSelect.svelte';
	import { t } from '../i18n.svelte';
	import InfoTip from '../InfoTip.svelte';
	import { displayName } from '../session.svelte';
	import type { Copyright, Performer, Tag } from '../api/types';
	import { rules } from '../validation';
	import type { Annotation, Mode } from './draft.svelte';
	import Editor from './Editor.svelte';
	import { allSegmentsDone, canProceed, checkboxLocked, detailsProblem, segmentProblems, urlProblem } from './rules';
	import SegmentForm from './SegmentForm.svelte';
	import TagInput from './TagInput.svelte';

	let {
		src,
		filename,
		uploadedBy = displayName(),
		annotation = $bindable(),
		catalog,
		performers,
		tags,
		copyrights,
		busy = false,
		blocker = '',
		onaddperformer,
		onproceed,
		oncancel,
		focus = null,
		children
	}: {
		src: string;
		/** The video's original file name. */
		filename: string;
		/** Who uploaded it (display name); null: user unknown. Default: the current user. */
		uploadedBy?: string | null;
		annotation: Annotation;
		catalog: Catalog;
		performers: Performer[];
		tags: Tag[];
		/** The copyrights to choose from, in order (/api/copyrights). */
		copyrights: Copyright[];
		/** Working (upload, saving): no change, no Proceed. */
		busy?: boolean;
		/** Why Proceed is not possible, from the page (e.g. the server cannot receive uploads). */
		blocker?: string;
		onaddperformer: (name: string) => Promise<Performer>;
		onproceed: () => void;
		oncancel: () => void;
		/** The segment to open on (the Videos page's link from a thumbnail): selected,
		 * the video at its begin, its form scrolled to once the video is loaded. */
		focus?: { key: number; begin: number } | null;
		/** Shown above the buttons (e.g. the upload's progress). */
		children?: Snippet;
	} = $props();

	let duration = $state(0);
	let playable = $state(true);
	let selected = $state<number | null>(untrack(() => focus?.key ?? null));
	let loaded = $state(false); // the video: the layout above the forms is final
	const urlId = $props.id();

	const details = $derived(detailsProblem(annotation));
	const ready = $derived(!blocker && !details && canProceed(annotation, duration, playable));
	const reason = $derived.by(() => {
		if (ready) return '';
		if (blocker) return blocker;
		if (details === 'copyright') return t('upload.reason.copyright');
		if (details === 'url') return t('upload.reason.url');
		if (!playable) return t('upload.reason.not_playable');
		if (annotation.mode === null && !annotation.segments.length) return t('upload.reason.no_segment');
		return t('upload.reason.incomplete');
	});

	function setMode(event: Event, mode: Mode) {
		const n = annotation.segments.length;
		if (mode === 'none' && n && !confirm(t('upload.mode.discard_confirm', { n }))) {
			(event.currentTarget as HTMLInputElement).checked = false;
			return;
		}
		if (mode === 'none') annotation.segments = [];
		annotation.mode = mode;
	}
</script>

<section class="card">
	<div class="about">
		<strong class="filename">{filename}</strong>
		<span class="uploader">{t('upload.uploaded_by', { name: uploadedBy ?? t('common.deleted_user') })}</span>
	</div>
	<Editor
		{src}
		bind:draft={annotation}
		bind:duration
		bind:playable
		bind:selected
		start={focus?.begin}
		onready={() => (loaded = true)}
	/>
	{#if !playable}
		<ErrorMessage error={t('upload.not_playable')} role={null} />
	{/if}
</section>

<section class="card details" aria-labelledby="{urlId}-details">
	<h2 id="{urlId}-details">{t('upload.details')}</h2>
	<CopyrightSelect {copyrights} bind:value={annotation.copyright} disabled={busy} />
	<TagInput available={tags} bind:value={annotation.tags} label={t('upload.video_tags')} />
	<div class="url">
		<span class="name">
			<label for="{urlId}-url">{t('upload.url')}</label>
			<InfoTip name={t('upload.url')}><p>{t('upload.url_tip')}</p></InfoTip>
		</span>
		<input
			id="{urlId}-url"
			type="url"
			inputmode="url"
			autocapitalize="none"
			autocorrect="off"
			spellcheck="false"
			placeholder="https://"
			maxlength={rules.video_url.max_length}
			disabled={busy}
			aria-invalid={urlProblem(annotation.url)}
			bind:value={annotation.url}
		/>
		{#if urlProblem(annotation.url)}
			<ErrorMessage error={t('upload.url_invalid')} role={null} />
		{/if}
	</div>
	<fieldset class="mode" disabled={busy}>
		<legend>{t('upload.mode.label')}</legend>
		<label class="choice">
			<input type="radio" name="mode" checked={annotation.mode === 'later'} onchange={(e) => setMode(e, 'later')} />
			{t('upload.mode.later')}
		</label>
		<label class="choice">
			<input type="radio" name="mode" checked={annotation.mode === 'none'} onchange={(e) => setMode(e, 'none')} />
			{t('upload.mode.none')}
		</label>
		<button
			type="button"
			class="secondary"
			disabled={annotation.mode === null}
			onclick={() => (annotation.mode = null)}
		>
			{t('upload.mode.clear')}
		</button>
	</fieldset>
</section>

{#if annotation.mode !== 'none' && playable}
	<section class="segments">
		<h2>{t('upload.segments')}</h2>
		{#if !annotation.segments.length}
			<p class="hint">{t('upload.no_segments_yet')}</p>
		{/if}
		{#each annotation.segments as segment, i (segment.key)}
			<SegmentForm
				bind:segment={annotation.segments[i]}
				number={i + 1}
				{catalog}
				{performers}
				{tags}
				problems={segmentProblems(segment, duration)}
				selected={segment.key === selected}
				reveal={loaded && segment.key === focus?.key}
				onselect={() => (selected = segment.key)}
				{onaddperformer}
				ondelete={() => annotation.segments.splice(i, 1)}
			/>
		{/each}
	</section>
{/if}

<section class="card finish">
	<label class="choice">
		<input
			type="checkbox"
			checked={allSegmentsDone(annotation.mode, annotation.allSegmentsDone)}
			disabled={checkboxLocked(annotation.mode) || busy}
			onchange={(e) => (annotation.allSegmentsDone = e.currentTarget.checked)}
		/>
		{t('upload.all_done')}
	</label>

	{@render children?.()}
	{#if reason}<p class="hint">{reason}</p>{/if}

	<div class="buttons">
		<button type="button" class="secondary" onclick={oncancel}>{t('common.cancel')}</button>
		<button type="button" disabled={!ready || busy} onclick={() => ready && onproceed()}>{t('upload.proceed')}</button>
	</div>
</section>

<style>
	h2 {
		font-size: var(--text-lg);
		margin: 0 0 var(--space-2);
	}
	.card {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.about {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
	}
	.filename {
		overflow-wrap: anywhere;
	}
	.uploader {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.details {
		gap: var(--space-4);
	}
	.details h2 {
		margin: 0;
	}
	.url {
		display: grid;
		gap: var(--space-1);
	}
	.url .name {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--text-label);
		color: var(--muted);
	}
	.mode {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-5);
		margin: 0;
		padding: 0;
		border: 0;
	}
	.mode legend {
		float: left;
		width: 100%;
		padding: 0;
		font-size: var(--text-label);
		color: var(--muted);
	}
	label.choice {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-md);
		color: var(--text);
	}
	.segments {
		display: grid;
		gap: var(--space-3);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
