// The shared components are used: errors shown through ErrorMessage (announced, with
// the request ID of a server failure), icon-only buttons through IconButton (one label
// for both the tooltip and the accessible name). Username fields: typed as is.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('..', import.meta.url).pathname;
// Widgets with their own markup (a flag menu, a progress ring): they label themselves.
const OWN_BUTTONS = ['lib/LanguageMenu.svelte', 'lib/OfflineToggle.svelte'];

function svelteFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? svelteFiles(path) : name.endsWith('.svelte') ? [path] : [];
	});
}
const markup = (path: string) => readFileSync(join(SRC, path), 'utf8').replace(/<style[\s\S]*?<\/style>/g, '');
const files = svelteFiles(SRC).map((path) => relative(SRC, path));

describe('shared components', () => {
	it('errors are shown through ErrorMessage', () => {
		const offenders = files.filter((path) => path !== 'lib/ErrorMessage.svelte' && /class="error/.test(markup(path)));
		expect(offenders).toEqual([]);
	});

	it('icon-only buttons are IconButtons (the same title and aria-label written twice)', () => {
		const offenders = files
			.filter((path) => path !== 'lib/IconButton.svelte' && !OWN_BUTTONS.includes(path))
			.flatMap((path) =>
				[...markup(path).matchAll(/<button\b([^>]*?)>/gs)]
					.map(([, attrs]) => [
						/\btitle=(\{[^}]*\}|"[^"]*")/.exec(attrs)?.[1],
						/\baria-label=(\{[^}]*\}|"[^"]*")/.exec(attrs)?.[1]
					])
					.filter(([title, label]) => title && title === label)
					.map(([title]) => `${path}: ${title}`)
			);
		expect(offenders).toEqual([]);
	});

	it('a username field is typed as is: no capital, correction or spelling check', () => {
		// The input right after the label's "Username" text, marked mandatory or not (hidden read-only
		// copies for password managers have no label and nothing to type).
		const fields = files.flatMap((path) =>
			[...markup(path).matchAll(/\{t\('common\.username'\)\}(?:<\/Required>)?\s*<input\b([^>]*?)\/>/gs)].map(
				([, attrs]) => ({
					path,
					attrs
				})
			)
		);
		expect(fields.map((f) => f.path).sort()).toEqual([
			'lib/AccountWizard.svelte',
			'routes/(app)/admin/users/+page.svelte',
			'routes/login/+page.svelte'
		]);
		for (const { path, attrs } of fields) {
			for (const attribute of ['autocapitalize="none"', 'autocorrect="off"', 'spellcheck="false"']) {
				expect(attrs, `${path}: ${attribute}`).toContain(attribute);
			}
		}
	});

	it('a mandatory field shows it: its name in Required (the asterisk with a "Mandatory" tooltip)', () => {
		// The comment's text: its only field, named by its placeholder (no label shown).
		const unmarked = ['lib/techniques/CommentForm.svelte'];
		const offenders = files
			.filter((path) => !unmarked.includes(path) && path !== 'lib/Required.svelte')
			.filter((path) => {
				const text = markup(path);
				const fields = [...text.matchAll(/<(input|select|textarea)\b[^>]*>/gs)].filter(([tag]) =>
					/\srequired(?=[\s/>])|\{required\}/.test(tag)
				).length;
				const marked = (text.match(/<Required>/g) ?? []).length;
				return fields > marked;
			});
		expect(offenders).toEqual([]);
	});
});
