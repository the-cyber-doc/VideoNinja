<script lang="ts">
	// The change log, for every user: built into the app (changelog.json), offline too.
	import { version } from '#lib/about.js';
	import { url } from '#lib/base.js';
	import { CHANGELOG, UNRELEASED, shown } from '#lib/changelog.js';
	import { i18n, t } from '#lib/i18n.svelte.js';

	const releases = $derived(shown(CHANGELOG, version, i18n.lang));
	const format = $derived(new Intl.DateTimeFormat(i18n.lang, { dateStyle: 'long', timeZone: 'UTC' }));
</script>

<main class="card">
	<p class="back"><a href={url('/about')}>{t('about.title')}</a></p>
	<h1>{t('changelog.title')}</h1>
	{#each releases as release (release.version)}
		<section aria-labelledby="release-{release.version}">
			<h2 id="release-{release.version}">
				{release.version === UNRELEASED
					? t('changelog.unreleased')
					: t('changelog.version', { version: release.version })}
			</h2>
			<p class="meta">
				{#if release.date}
					<time datetime={release.date}>{format.format(new Date(`${release.date}T00:00:00Z`))}</time>
				{/if}
				{#if release.installed}
					<span class="installed">{t('changelog.installed')}</span>
				{/if}
			</p>
			{#each release.groups as group (group.kind)}
				<h3>{t(`changelog.kind.${group.kind}`)}</h3>
				<ul>
					{#each group.texts as text, i (i)}
						<li>{text}</li>
					{/each}
				</ul>
			{/each}
		</section>
	{/each}
</main>

<style>
	.back {
		margin: 0 0 var(--space-2);
		font-size: var(--text-label);
	}
	h1 {
		margin: 0 0 var(--space-5);
	}
	section + section {
		border-top: 1px solid var(--border);
		margin-top: var(--space-6);
		padding-top: var(--space-4);
	}
	h2 {
		font-size: var(--text-lg);
		margin: 0;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin: var(--space-1) 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-label);
	}
	.installed {
		background: var(--accent);
		color: var(--accent-text);
		border-radius: var(--radius-pill);
		padding: var(--space-0) var(--space-3);
	}
	h3 {
		font-size: var(--text-md);
		margin: var(--space-3) 0 var(--space-1);
	}
	ul {
		margin: 0;
		padding-left: var(--space-6);
		display: grid;
		gap: var(--space-1);
	}
	li {
		overflow-wrap: anywhere;
	}
</style>
