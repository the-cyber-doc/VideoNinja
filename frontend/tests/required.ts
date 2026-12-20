// Mandatory fields: their label ends with an asterisk whose tooltip (its title) says so in the page's
// language; optional ones have none. The asterisk is drawn by CSS: not part of the field's name (`exact` labels).
import { expect, type Locator, type Page } from '@playwright/test';

const TOOLTIP = { en: 'Mandatory', fr: 'Obligatoire' };

/** The marker of the field `name` inside `scope` (null: none), read from the field's own label. A
 * string is the label's exact text; a select inside its label needs a pattern (its options are text too). */
async function markerOf(scope: Page | Locator, name: string | RegExp) {
	const field = scope.getByLabel(name, { exact: true });
	await expect(field).toBeVisible();
	return field.evaluate((el: HTMLInputElement) => {
		const mark = el.labels?.[0]?.querySelector('abbr.required');
		if (!mark) return null;
		const box = mark.getBoundingClientRect();
		return {
			text: getComputedStyle(mark, '::after').content,
			title: mark.getAttribute('title'),
			hidden: mark.getAttribute('aria-hidden'),
			shown: box.width > 0 && box.height > 0,
			required: el.required
		};
	});
}

/** Each field named is required and marked, its marker's tooltip in `lang`. */
export async function expectMandatory(scope: Page | Locator, names: (string | RegExp)[], lang: 'en' | 'fr' = 'en') {
	for (const name of names)
		expect(await markerOf(scope, name), String(name)).toEqual({
			text: '"*"',
			title: TOOLTIP[lang],
			hidden: 'true',
			shown: true,
			required: true
		});
}

/** Each field named has no marker. */
export async function expectOptional(scope: Page | Locator, names: (string | RegExp)[]) {
	for (const name of names) expect(await markerOf(scope, name), String(name)).toBeNull();
}
