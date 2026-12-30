import { describe, expect, it } from 'vitest';
import { CHANGELOG, compareVersions, problems, shown, type Release } from './changelog';
import { LANGUAGES } from './i18n.svelte';

const LANGS = Object.keys(LANGUAGES);
const change = (kind: string, en: string, fr = `${en} (fr)`) => ({ kind, en, fr });

describe('the change log file', () => {
	it('has no problem: every language, versions newest first, dates', () => {
		expect(problems(CHANGELOG, LANGS)).toEqual([]);
	});

	it('goes back to the first release', () => {
		expect(CHANGELOG.at(-1)?.version).toBe('0.0.1');
	});
});

describe('compareVersions', () => {
	it('compares the numbers, then a pre-release before its release', () => {
		expect(compareVersions('0.0.10', '0.0.9')).toBeGreaterThan(0);
		expect(compareVersions('1.0.0', '0.9.9')).toBeGreaterThan(0);
		expect(compareVersions('0.1.0', '0.1.0')).toBe(0);
		expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
		expect(compareVersions('1.0.0', '1.0.0-rc.1')).toBeGreaterThan(0);
		expect(compareVersions('1.0.0-rc.1', '1.0.0-rc.2')).toBeLessThan(0);
		expect(compareVersions('1.0.0-rc.2', '1.0.0-rc.1')).toBeGreaterThan(0);
		expect(compareVersions('1.0.0-rc.1', '1.0.0-rc.1')).toBe(0);
	});
});

describe('problems', () => {
	const good: Release[] = [
		{ version: 'unreleased', changes: [] },
		{ version: '0.2.0', date: '2026-02-01', changes: [change('added', 'B')] },
		{ version: '0.1.0', date: '2026-01-01', changes: [change('fixed', 'A')] }
	];

	it('accepts a good file, with or without unreleased changes', () => {
		expect(problems(good, LANGS)).toEqual([]);
		expect(problems(good.slice(1), LANGS)).toEqual([]);
	});

	it('finds each problem', () => {
		expect(
			problems(
				[
					{ version: '0.1.0', date: '2026-01-01', changes: [change('added', 'A')] },
					{ version: 'unreleased', date: '2026-01-02', changes: [] },
					{ version: 'v0.3', changes: [] },
					{ version: '0.2.0', date: '2026-02-30', changes: [{ kind: 'removed', en: ' ', de: 'x' }] },
					{ version: '0.2.0', date: '2026-02-01', changes: [change('added', 'B')] },
					{ version: '0.1.5', date: '2026-03-01', changes: [change('added', 'C')] }
				],
				LANGS
			)
		).toEqual([
			'"unreleased" must come first',
			'unreleased: no date',
			'v0.3: not a version',
			'v0.3: no valid date',
			'v0.3: no change',
			'0.2.0: no valid date',
			'0.2.0 #1: kind removed',
			'0.2.0 #1: no en text',
			'0.2.0 #1: no fr text',
			'0.2.0 #1: unknown language de',
			'0.2.0: listed twice',
			'0.2.0: not newest first',
			'0.1.5: dated after 0.2.0'
		]);
	});
});

describe('shown', () => {
	const log: Release[] = [
		{ version: 'unreleased', changes: [change('fixed', 'Soon')] },
		{
			version: '0.2.0',
			date: '2026-02-01',
			changes: [change('security', 'S'), change('added', 'A1'), change('added', 'A2'), { kind: 'fixed', en: 'F' }]
		},
		{ version: '0.1.0', date: '2026-01-01', changes: [change('changed', 'C')] }
	];

	it('a release: its own version marked installed, nothing unreleased', () => {
		expect(shown(log, '0.2.0', 'fr')).toEqual([
			{
				version: '0.2.0',
				date: '2026-02-01',
				installed: true,
				groups: [
					{ kind: 'added', texts: ['A1 (fr)', 'A2 (fr)'] },
					{ kind: 'fixed', texts: ['F'] }, // English when missing
					{ kind: 'security', texts: ['S (fr)'] }
				]
			},
			{ version: '0.1.0', date: '2026-01-01', installed: false, groups: [{ kind: 'changed', texts: ['C (fr)'] }] }
		]);
	});

	it('a development build: the unreleased changes first, marked installed', () => {
		const releases = shown(log, 'dev', 'en');
		expect(releases.map((r) => [r.version, r.date, r.installed])).toEqual([
			['unreleased', null, true],
			['0.2.0', '2026-02-01', false],
			['0.1.0', '2026-01-01', false]
		]);
		expect(releases[0].groups).toEqual([{ kind: 'fixed', texts: ['Soon'] }]);
	});

	it('no unreleased entry shown while it has no change', () => {
		const empty = [{ version: 'unreleased', changes: [] }, ...log.slice(1)];
		expect(shown(empty, 'dev', 'en').map((r) => r.version)).toEqual(['0.2.0', '0.1.0']);
	});
});
