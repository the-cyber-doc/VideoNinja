<script lang="ts">
	// The thumbnails of a technique's video segments, with their duration and, under it,
	// their tags (named in the catalogue's language: segmentTagLabels). Clicking
	// one plays its clip (SegmentPlayer). Bottom right of each: whether its clip is
	// on this device, and a button to download or remove it (OfflineToggle). Bottom
	// left: a link to its video's page, on that segment (SegmentLink, video managers).
	// Pictures and clips are served by /media/segment/<id>… (session + access
	// checked by the app), and kept by the service worker for offline use.
	import type { CatalogTag, Segment } from '../catalog.svelte';
	import { i18n, t } from '../i18n.svelte';
	import { segmentDuration, thumbnailUrl } from '../media';
	import OfflineToggle from '../OfflineToggle.svelte';
	import { segmentTagLabels } from '../tags';
	import { formatTime } from '../time';
	import SegmentLink from './SegmentLink.svelte';
	import SegmentPlayer from './SegmentPlayer.svelte';

	let { segments, tags, title }: { segments: Segment[]; tags?: CatalogTag[]; title: string } = $props();
	let failed = $state<Record<number, boolean>>({});
	let playing = $state<Segment | null>(null);
</script>

{#if segments.length}
	<ul>
		{#each segments as segment (segment.id)}
			{@const duration = formatTime(segmentDuration(segment))}
			{@const labels = segmentTagLabels(segment.tags, tags, i18n.lang)}
			<li data-id={segment.id}>
				<button type="button" aria-label={t('technique.play', { duration })} onclick={() => (playing = segment)}>
					{#if failed[segment.id]}
						<span class="placeholder"></span>
					{:else}
						<img src={thumbnailUrl(segment)} alt="" loading="lazy" onerror={() => (failed[segment.id] = true)} />
					{/if}
					<span class="duration">{duration}</span>
				</button>
				<!-- Over the picture's bottom corners, beside the play button (not inside it). -->
				<span class="corner">
					<SegmentLink {segment} />
					<span class="end"><OfflineToggle segments={[segment]} /></span>
				</span>
				{#if labels.length}
					<ul class="tags">
						{#each labels as label, i (i)}
							<li>{label.value ? t('technique.tag_value', { name: label.name, value: label.value }) : label.name}</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
	</ul>
	{#if playing}
		<SegmentPlayer segment={playing} {title} onclose={() => (playing = null)} />
	{/if}
{:else}
	<p class="hint">{t('technique.no_videos')}</p>
{/if}

<style>
	ul:not(.tags) {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	button {
		display: grid;
		gap: var(--space-1);
		width: 100%;
		padding: 0;
		font-size: var(--text-sm);
		color: var(--muted);
		text-align: center;
		background: none;
		border: 0;
		cursor: pointer;
	}
	button:hover img,
	button:focus-visible img {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	li {
		position: relative;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-1);
		margin: var(--space-1) 0 0;
		padding: 0;
		list-style: none;
	}
	.tags li {
		padding: 0 var(--space-2);
		font-size: var(--text-xs);
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: var(--radius-pill);
		overflow-wrap: anywhere;
	}
	/* The picture's area (same width and ratio): the link at the bottom left, the
	   offline button at the bottom right (each in its corner, the other one or not). */
	.corner {
		position: absolute;
		inset: 0 0 auto 0;
		aspect-ratio: 16 / 9;
		display: flex;
		align-items: flex-end;
		padding: var(--space-1);
		pointer-events: none;
	}
	.end {
		margin-inline-start: auto;
	}
	.corner :global(button),
	.corner :global(a) {
		pointer-events: auto;
	}
	img,
	.placeholder {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		background: var(--border);
		border-radius: var(--radius-sm);
	}
	.duration {
		font-variant-numeric: tabular-nums;
	}
</style>
