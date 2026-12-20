// The copyrights as /api/copyrights sends them (typed: a wrong field fails `npm run check`), in
// their order, in the request's language; and the info tip's checks, shared by the mocked specs.
import { expect, type Locator, type Page } from '@playwright/test';
import type { Copyright } from '../src/lib/api/types';

const DESCRIBED: Record<'en' | 'fr', Omit<Copyright, 'entitled'>[]> = {
	en: [
		{ id: 'none', name: 'No copyright', description: 'Any publicly available content regardless of its origin.' },
		{
			id: 'kanninkan',
			name: 'Kanninkan',
			description: 'All content produced by the Kanninkan, including recordings of Kacem’s seminar we organized.'
		},
		{ id: 'kacem_zoughari', name: 'Kacem Zoughari', description: 'All books written by Kacem as well as Onmitsukage.' },
		{ id: 'standard', name: 'Standard', description: 'All other copyrighted content.' }
	],
	fr: [
		{
			id: 'none',
			name: 'Sans droit d’auteur',
			description: 'Tout contenu accessible publiquement, quelle que soit son origine.'
		},
		{
			id: 'kanninkan',
			name: 'Kanninkan',
			description:
				'Tout le contenu produit par le Kanninkan, y compris les enregistrements des stages de Kacem que nous avons organisés.'
		},
		{
			id: 'kacem_zoughari',
			name: 'Kacem Zoughari',
			description: 'Tous les livres écrits par Kacem ainsi qu’Onmitsukage.'
		},
		{ id: 'standard', name: 'Standard', description: 'Tout autre contenu protégé par le droit d’auteur.' }
	]
};
/** Every one entitled (the user's groups give access to all of them), unless a test says otherwise. */
export const COPYRIGHTS: Record<'en' | 'fr', Copyright[]> = {
	en: DESCRIBED.en.map((c) => ({ ...c, entitled: true })),
	fr: DESCRIBED.fr.map((c) => ({ ...c, entitled: true }))
};

/** /api/copyrights answered in the request's language; those `hidden` not entitled (the user's groups
 * give no access to what falls under them). */
export const routeCopyrights = (page: Page, hidden: string[] = []) =>
	page.route('/api/copyrights', (r) =>
		r.fulfill({
			json: COPYRIGHTS[r.request().headers()['accept-language'] === 'fr' ? 'fr' : 'en'].map((c) => ({
				...c,
				entitled: !hidden.includes(c.id)
			}))
		})
	);

/** The copyright select inside `scope` (its label, exact: the tip's button is "About: Copyright"). */
export const copyrightSelect = (scope: Page | Locator, label = 'Copyright') => scope.getByLabel(label, { exact: true });

/** The select offers "Choose…" (not selectable) then every copyright in order; the chosen one shows. */
export async function expectCopyrightChoices(select: Locator, lang: 'en' | 'fr' = 'en') {
	const choose = lang === 'fr' ? 'Choisir…' : 'Choose…';
	await expect(select.locator('option')).toHaveText([choose, ...COPYRIGHTS[lang].map((c) => c.name)]);
	await expect(select.locator('option').first()).toBeDisabled();
}

/** The tip of the field `name` inside `scope`: opened by its (i) button, then its text, closed by Escape
 * and by a click outside; inside the viewport. Returns the tip (closed). */
export async function checkTip(
	page: Page,
	scope: Page | Locator,
	name: string,
	texts: string[],
	lang: 'en' | 'fr' = 'en'
) {
	const about = lang === 'fr' ? `À propos : ${name}` : `About: ${name}`;
	const button = scope.getByRole('button', { name: about, exact: true });
	const tip = page.locator(`#${await button.getAttribute('aria-controls')}`);
	await expect(tip).toBeHidden();
	await button.click();
	await expect(tip).toBeVisible();
	for (const text of texts) await expect(tip).toContainText(text);
	const box = (await tip.boundingBox())!;
	const viewport = page.viewportSize()!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
	expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
	await page.keyboard.press('Escape');
	await expect(tip).toBeHidden();
	await button.click();
	await expect(tip).toBeVisible();
	await scope.locator('label', { hasText: name }).first().click(); // outside (the field's label): light dismiss
	await expect(tip).toBeHidden();
	return tip;
}
