// The change log (changelog.json): what each release changed, for every user, in every
// language. Written by hand with each change, under "unreleased"; at a release that entry
// takes the version and the date (CI checks it: tools/changelog.py, which also writes the
// GitHub release's notes from it).
import file from './changelog.json';

export const KINDS = ['added', 'changed', 'fixed', 'security'] as const;
export type Kind = (typeof KINDS)[number];
export const UNRELEASED = 'unreleased';
const DEFAULT_LANG = 'en';

export interface Change {
	kind: string;
	[lang: string]: string;
}
export interface Release {
	version: string;
	date?: string;
	changes: Change[];
}
export const CHANGELOG: Release[] = file;

/** A release as the page shows it: its changes in one language, grouped by kind. */
export interface ShownRelease {
	version: string; // UNRELEASED for the changes not released yet
	date: string | null;
	installed: boolean;
	groups: { kind: Kind; texts: string[] }[];
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** < 0 when `a` is older than `b` (numbers, then a pre-release before its release). Both
 * must be versions (`problems` checks them first). */
export function compareVersions(a: string, b: string): number {
	const [, ...x] = VERSION.exec(a) as RegExpExecArray;
	const [, ...y] = VERSION.exec(b) as RegExpExecArray;
	for (let i = 0; i < 3; i++) {
		const d = Number(x[i]) - Number(y[i]);
		if (d) return d;
	}
	if (x[3] === y[3]) return 0;
	if (x[3] === undefined) return 1;
	if (y[3] === undefined) return -1;
	return x[3] < y[3] ? -1 : 1;
}

const validDate = (date: string) =>
	DATE.test(date) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);

/** What is wrong with the file, one line each; [] when fine. */
export function problems(releases: Release[], languages: readonly string[]): string[] {
	const found: string[] = [];
	const seen = new Set<string>();
	releases.forEach((release, i) => {
		const { version, date, changes } = release;
		const unreleased = version === UNRELEASED;
		if (unreleased && i > 0) found.push('"unreleased" must come first');
		if (!unreleased && !VERSION.test(version)) found.push(`${version}: not a version`);
		if (seen.has(version)) found.push(`${version}: listed twice`);
		seen.add(version);
		if (unreleased && date !== undefined) found.push('unreleased: no date');
		if (!unreleased && (date === undefined || !validDate(date))) found.push(`${version}: no valid date`);
		if (!unreleased && changes.length === 0) found.push(`${version}: no change`);
		const previous = releases[i - 1];
		if (previous && VERSION.test(previous.version) && VERSION.test(version)) {
			if (compareVersions(previous.version, version) <= 0) found.push(`${version}: not newest first`);
			if (date && previous.date && previous.date < date) found.push(`${version}: dated after ${previous.version}`);
		}
		changes.forEach((change, j) => {
			if (!(KINDS as readonly string[]).includes(change.kind)) found.push(`${version} #${j + 1}: kind ${change.kind}`);
			for (const lang of languages) {
				if (!change[lang]?.trim()) found.push(`${version} #${j + 1}: no ${lang} text`);
			}
			for (const key of Object.keys(change)) {
				if (key !== 'kind' && !languages.includes(key)) found.push(`${version} #${j + 1}: unknown language ${key}`);
			}
		});
	});
	return found;
}

/** The releases to show, newest first, in `lang` (English when missing). The changes not
 * released yet only in a build that is not a release (development), when there are some. */
export function shown(releases: Release[], installed: string, lang: string): ShownRelease[] {
	const isRelease = releases.some((r) => r.version === installed && r.version !== UNRELEASED);
	return releases
		.filter((r) => (r.version === UNRELEASED ? !isRelease && r.changes.length > 0 : true))
		.map((r) => ({
			version: r.version,
			date: r.date ?? null,
			installed: r.version === installed || (r.version === UNRELEASED && !isRelease),
			groups: KINDS.map((kind) => ({
				kind,
				texts: r.changes.filter((c) => c.kind === kind).map((c) => c[lang] || c[DEFAULT_LANG])
			})).filter((g) => g.texts.length > 0)
		}));
}
