// The Accesses page's groups and entitlements as the API sends them (typed: a wrong field fails
// `npm run check`), for the mocked specs.
import type { Page } from '@playwright/test';
import type { Entitlement, Group, GroupEntitlements } from '../src/lib/api/types';

export const ENTITLEMENTS: Record<'en' | 'fr', Entitlement[]> = {
	en: [
		{ id: 'none', name: 'No copyright' },
		{ id: 'kanninkan', name: 'Kanninkan' },
		{ id: 'kacem_zoughari', name: 'Kacem Zoughari' },
		{ id: 'standard', name: 'Standard' }
	],
	fr: [
		{ id: 'none', name: 'Sans droit d’auteur' },
		{ id: 'kanninkan', name: 'Kanninkan' },
		{ id: 'kacem_zoughari', name: 'Kacem Zoughari' },
		{ id: 'standard', name: 'Standard' }
	]
};

/** The seeded groups, by name. */
export const GROUPS: Group[] = [
	{ id: 3, name: 'guest', members: 0 },
	{ id: 2, name: 'kohai', members: 1 },
	{ id: 1, name: 'senpai', members: 2 }
];

export const MATRIX: GroupEntitlements[] = [
	{ group: 1, entitlements: ['kacem_zoughari', 'kanninkan', 'none', 'standard'] },
	{ group: 2, entitlements: ['kanninkan', 'none'] },
	{ group: 3, entitlements: ['kanninkan', 'none'] }
];

/** The groups, the entitlements (in the request's language) and the matrix; none of them by default. */
export async function routeAccesses(page: Page, groups: Group[] = [], matrix: GroupEntitlements[] = []) {
	await page.route('/api/admin/groups', (r) => r.fulfill({ json: groups }));
	await page.route('/api/admin/group-entitlements', (r) => r.fulfill({ json: matrix }));
	await page.route('/api/admin/entitlements', (r) =>
		r.fulfill({ json: ENTITLEMENTS[r.request().headers()['accept-language'] === 'fr' ? 'fr' : 'en'] })
	);
}
