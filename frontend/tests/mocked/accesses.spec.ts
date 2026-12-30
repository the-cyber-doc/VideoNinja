import { expect, test, type Page } from '@playwright/test';
import type { Group, GroupEntitlements, UserRow } from '../../src/lib/api/types';
import { ENTITLEMENTS, GROUPS, MATRIX } from '../accesses';
import { expectMandatory } from '../required';

// The Accesses page (former User Management): the users' groups, the groups, the matrix of groups ×
// entitlements. The API is faked and keeps what the page sends.
const ADMIN = { username: 'admin', name: 'Sensei', role: 'admin', role_name: 'Admin', access: ['user_mgmt'] };

interface Server {
	users: UserRow[];
	groups: Group[];
	matrix: GroupEntitlements[];
	sent: { method: string; path: string; body: unknown }[];
	/** The next write refused with this error code. */
	refuse: string | null;
}

async function accesses(page: Page, lang: 'en' | 'fr' = 'en'): Promise<Server> {
	if (lang === 'fr') await page.addInitScript(() => localStorage.setItem('lang', 'fr'));
	const server: Server = {
		users: [
			{ id: 1, username: 'admin', name: 'Sensei', role: 'admin', groups: [1], status: 'registered' },
			{ id: 2, username: 'hana', name: 'Hana', role: 'user', groups: [1, 2], status: 'registered' },
			{ id: 3, username: 'kenji', name: null, role: 'user', groups: [], status: 'invited' }
		],
		groups: structuredClone(GROUPS),
		matrix: structuredClone(MATRIX),
		sent: [],
		refuse: null
	};
	const write = (r: Parameters<Parameters<Page['route']>[1]>[0], apply: () => unknown, status = 204) => {
		const path = new URL(r.request().url()).pathname;
		server.sent.push({ method: r.request().method(), path, body: r.request().postDataJSON() });
		if (server.refuse) {
			const code = server.refuse;
			server.refuse = null;
			return r.fulfill({ status: 404, json: { code, detail: code, params: {} } });
		}
		const answer = apply();
		return status === 204 ? r.fulfill({ status }) : r.fulfill({ status, json: answer });
	};
	await page.route('/api/setup/status', (r) => r.fulfill({ json: { initialized: true } }));
	await page.route('/api/auth/me', (r) => r.fulfill({ json: ADMIN }));
	await page.route('/api/admin/roles', (r) =>
		r.fulfill({
			json: [
				{ id: 'admin', name: lang === 'fr' ? 'Administrateur' : 'Admin' },
				{ id: 'user', name: lang === 'fr' ? 'Utilisateur' : 'User' }
			]
		})
	);
	await page.route('/api/admin/users', (r) => r.fulfill({ json: server.users }));
	await page.route('/api/admin/users/*/groups', (r) =>
		write(r, () => {
			const id = Number(new URL(r.request().url()).pathname.split('/')[4]);
			const { groups } = r.request().postDataJSON() as { groups: number[] };
			server.users = server.users.map((u) => (u.id === id ? { ...u, groups } : u));
		})
	);
	await page.route('/api/admin/entitlements', (r) =>
		r.fulfill({ json: ENTITLEMENTS[r.request().headers()['accept-language'] === 'fr' ? 'fr' : 'en'] })
	);
	await page.route('/api/admin/groups', (r) =>
		r.request().method() === 'GET'
			? r.fulfill({ json: server.groups })
			: write(
					r,
					() => {
						const group = { id: 9, name: (r.request().postDataJSON() as { name: string }).name, members: 0 };
						server.groups = [...server.groups, group].sort((a, b) => a.name.localeCompare(b.name));
						server.matrix = [...server.matrix, { group: 9, entitlements: [] }];
						return group;
					},
					201
				)
	);
	await page.route('/api/admin/groups/*', (r) =>
		write(r, () => {
			const id = Number(new URL(r.request().url()).pathname.split('/').pop());
			server.groups = server.groups.filter((g) => g.id !== id);
			server.matrix = server.matrix.filter((m) => m.group !== id);
			server.users = server.users.map((u) => ({ ...u, groups: u.groups.filter((g) => g !== id) }));
		})
	);
	await page.route('/api/admin/group-entitlements', (r) =>
		r.request().method() === 'GET'
			? r.fulfill({ json: server.matrix })
			: write(r, () => (server.matrix = r.request().postDataJSON() as GroupEntitlements[]))
	);
	await page.goto('/accesses');
	// Loaded before the test goes on: a navigation meanwhile would cancel its requests (WebKit),
	// and the page, without its user, would leave for the home page in the middle of the next one.
	await expect(page.getByRole('heading', { name: lang === 'fr' ? 'Accès' : 'Accesses', level: 1 })).toBeVisible();
	return server;
}

const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });

test('the former User Management address leads to Accesses', async ({ page }) => {
	await accesses(page);
	await page.goto('/admin/users');
	await expect(page).toHaveURL('/accesses');
	await expect(page.getByRole('heading', { name: 'Accesses', level: 1 })).toBeVisible();
	for (const name of ['Users', 'Groups', 'Entitlements']) {
		await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
	}
	// Users first, then groups, then entitlements.
	await expect(page.getByRole('heading', { level: 2 })).toHaveText(['New user', 'Users', 'Groups', 'Entitlements']);
});

test("a user's groups: chosen in the drop-down, saved once it closes", async ({ page }) => {
	const server = await accesses(page);
	const hana = row(page, 'hana').getByRole('button', { name: 'Groups of hana' });
	await expect(hana).toHaveText('kohai, senpai'); // in the groups' order (by name)
	const kenji = row(page, 'kenji').getByRole('button', { name: 'Groups of kenji' });
	await expect(kenji).toHaveText('No group');

	await kenji.click();
	const list = page.getByRole('group', { name: 'Groups of kenji' });
	await expect(list.getByRole('checkbox')).toHaveCount(3);
	await list.getByRole('checkbox', { name: 'guest' }).check();
	await list.getByRole('checkbox', { name: 'senpai' }).check();
	expect(server.sent).toEqual([]); // nothing until it closes
	await page.getByRole('heading', { name: 'Users' }).click(); // a click outside closes it
	await expect(list).toBeHidden();
	await expect
		.poll(() => server.sent)
		.toEqual([{ method: 'PUT', path: '/api/admin/users/3/groups', body: { groups: [1, 3] } }]);
	await expect(kenji).toHaveText('guest, senpai');

	// Opened and closed without a change: nothing sent. Escape closes it too, the focus back on the field.
	await kenji.click();
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();
	await expect(kenji).toBeFocused();
	expect(server.sent).toHaveLength(1);

	// By the keyboard: Enter opens, Tab reaches the boxes, Space ticks, Escape closes and saves.
	await kenji.press('Enter');
	await page.keyboard.press('Tab');
	await expect(list.getByRole('checkbox', { name: 'guest' })).toBeFocused();
	await page.keyboard.press('Space');
	await page.keyboard.press('Escape');
	await expect.poll(() => server.sent.at(-1)?.body).toEqual({ groups: [1] });
	await expect(kenji).toHaveText('senpai');
});

test("a user's groups refused: said, and the drop-down shows those they still have", async ({ page }) => {
	const server = await accesses(page);
	const hana = row(page, 'hana').getByRole('button', { name: 'Groups of hana' });
	server.refuse = 'group.unknown';
	await hana.click();
	await page.getByRole('group', { name: 'Groups of hana' }).getByRole('checkbox', { name: 'kohai' }).uncheck();
	await hana.click(); // the field again closes it
	await expect(page.getByRole('alert')).toHaveText('This group no longer exists.');
	await expect(hana).toHaveText('kohai, senpai');
});

test("a user's groups in a tooltip, under the mouse and on the keyboard's focus", async ({ page }) => {
	await accesses(page);
	const hana = row(page, 'hana').getByRole('button', { name: 'Groups of hana' });
	const tip = row(page, 'hana').getByRole('tooltip');
	await expect(tip).toBeHidden();
	await hana.hover();
	await expect(tip).toBeVisible();
	await expect(tip).toHaveText('kohai, senpai');
	await expect(hana).toHaveAccessibleDescription('kohai, senpai');
	await page.mouse.move(0, 0);
	await expect(tip).toBeHidden();

	await row(page, 'hana').getByRole('combobox', { name: 'Role of hana' }).focus();
	await page.keyboard.press('Tab');
	await expect(hana).toBeFocused();
	await expect(tip).toBeVisible();
	await expect(row(page, 'kenji').getByRole('button', { name: 'Groups of kenji' })).toHaveAccessibleDescription(
		'No group'
	);
});

test('groups: added by name, removed after a confirmation', async ({ page }) => {
	const server = await accesses(page);
	const section = page.getByRole('region', { name: 'Groups' });
	await expectMandatory(section, ['Group name']);
	await expect(section.getByRole('listitem')).toHaveText([/guest\s*0 member/, /kohai\s*1 member/, /senpai\s*2 member/]);

	await section.getByLabel('Group name').fill('  Shidoshi ');
	await section.getByRole('button', { name: 'Add' }).click();
	await expect(section.getByRole('listitem')).toHaveCount(4);
	expect(server.sent).toEqual([{ method: 'POST', path: '/api/admin/groups', body: { name: 'Shidoshi' } }]);
	await expect(section.getByLabel('Group name')).toHaveValue('');
	// The new group in the users' drop-downs and in the matrix at once.
	await row(page, 'kenji').getByRole('button', { name: 'Groups of kenji' }).click();
	await expect(page.getByRole('checkbox', { name: 'Shidoshi', exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('checkbox', { name: 'Shidoshi gives Standard' })).not.toBeChecked();

	server.refuse = 'group.exists';
	await section.getByLabel('Group name').fill('shidoshi');
	await section.getByRole('button', { name: 'Add' }).click();
	await expect(section.getByRole('alert')).toHaveText('A group already has this name.');

	const dialogs: string[] = [];
	let accept = false;
	page.on('dialog', (d) => (dialogs.push(d.message()), accept ? d.accept() : d.dismiss()));
	await section.getByRole('button', { name: 'Remove the group senpai' }).click();
	expect(dialogs).toEqual([
		'Remove the group senpai? Its 2 member(s) leave it and lose the entitlements it gave them.'
	]);
	expect(server.sent).toHaveLength(2); // cancelled: nothing sent
	accept = true;
	await section.getByRole('button', { name: 'Remove the group senpai' }).click();
	await expect(section.getByRole('listitem')).toHaveCount(3);
	expect(server.sent.at(-1)).toEqual({ method: 'DELETE', path: '/api/admin/groups/1', body: null });
	await expect(row(page, 'hana').getByRole('button', { name: 'Groups of hana' })).toHaveText('kohai');
	await expect(page.getByRole('row', { name: /^senpai/ })).toHaveCount(0);
});

test('entitlements: a matrix of groups × entitlements, saved by Save, put back by Cancel', async ({ page }) => {
	const server = await accesses(page);
	const section = page.getByRole('region', { name: 'Entitlements' });
	await expect(section.getByRole('columnheader')).toHaveText([
		'Group',
		'No copyright',
		'Kanninkan',
		'Kacem Zoughari',
		'Standard'
	]);
	await expect(section.getByRole('rowheader')).toHaveText(['guest', 'kohai', 'senpai']);
	const box = (group: string, entitlement: string) =>
		section.getByRole('checkbox', { name: `${group} gives ${entitlement}` });
	await expect(box('senpai', 'Standard')).toBeChecked();
	await expect(box('kohai', 'Standard')).not.toBeChecked();
	const save = section.getByRole('button', { name: 'Save' });
	const cancel = section.getByRole('button', { name: 'Cancel' });
	await expect(save).toBeDisabled();
	await expect(cancel).toBeDisabled();

	// Cancel: back to the saved boxes, nothing sent.
	await box('kohai', 'Standard').check();
	await box('senpai', 'No copyright').uncheck();
	await expect(save).toBeEnabled();
	await cancel.click();
	await expect(box('kohai', 'Standard')).not.toBeChecked();
	await expect(box('senpai', 'No copyright')).toBeChecked();
	await expect(save).toBeDisabled();
	expect(server.sent).toEqual([]);

	// Save: the whole matrix sent; the users' entitlements follow in the background.
	await box('guest', 'Kanninkan').uncheck();
	await box('guest', 'Kacem Zoughari').check();
	await save.click();
	await expect(section.getByRole('status')).toHaveText("Saved. The users' entitlements are being updated.");
	expect(server.sent).toEqual([
		{
			method: 'PUT',
			path: '/api/admin/group-entitlements',
			body: [
				{ group: 3, entitlements: ['kacem_zoughari', 'none'] },
				{ group: 2, entitlements: ['kanninkan', 'none'] },
				{ group: 1, entitlements: ['kacem_zoughari', 'kanninkan', 'none', 'standard'] }
			]
		}
	]);
	await expect(save).toBeDisabled();
	await page.reload();
	await expect(box('guest', 'Kacem Zoughari')).toBeChecked();
	await expect(box('guest', 'Kanninkan')).not.toBeChecked();

	// Refused: said, the draft kept to try again.
	server.refuse = 'group.unknown';
	await box('kohai', 'Standard').check();
	await save.click();
	await expect(section.getByRole('alert')).toHaveText('This group no longer exists.');
	await expect(box('kohai', 'Standard')).toBeChecked();
	await expect(save).toBeEnabled();
});

test('in French: the page, the groups and the matrix', async ({ page }) => {
	await accesses(page, 'fr');
	await expect(page.getByRole('heading', { name: 'Accès', level: 1 })).toBeVisible();
	await expect(page.getByRole('columnheader', { name: 'Groupes' })).toBeVisible();
	await expect(row(page, 'kenji').getByRole('button', { name: 'Groupes de kenji' })).toHaveText('Aucun groupe');
	const groups = page.getByRole('region', { name: 'Groupes' });
	await expect(groups.getByRole('button', { name: 'Ajouter' })).toBeVisible();
	await expect(groups.getByRole('button', { name: 'Supprimer le groupe kohai' })).toBeVisible();
	const matrix = page.getByRole('region', { name: 'Habilitations' });
	await expect(matrix.getByRole('columnheader').nth(1)).toHaveText('Sans droit d’auteur');
	await expect(matrix.getByRole('checkbox', { name: 'kohai donne Kanninkan' })).toBeChecked();
	await expect(matrix.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
	await expect(matrix.getByRole('button', { name: 'Annuler' })).toBeDisabled();
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('every section usable: the groups field, the list, the matrix scrolled sideways', async ({ page }) => {
		const server = await accesses(page);
		const hana = row(page, 'hana').getByRole('button', { name: 'Groups of hana' });
		await expect(hana).toBeVisible();
		await hana.tap();
		await page.getByRole('group', { name: 'Groups of hana' }).getByRole('checkbox', { name: 'guest' }).tap();
		await page.getByRole('heading', { name: 'Users' }).tap();
		await expect.poll(() => server.sent.at(-1)?.body).toEqual({ groups: [1, 2, 3] });

		const matrix = page.getByRole('region', { name: 'Entitlements' });
		const standard = matrix.getByRole('checkbox', { name: 'guest gives Standard' });
		await standard.scrollIntoViewIfNeeded();
		await standard.tap();
		await expect(standard).toBeChecked();
		await matrix.getByRole('button', { name: 'Save' }).tap();
		await expect.poll(() => server.sent.at(-1)?.path).toBe('/api/admin/group-entitlements');
		// Nothing wider than the screen but the matrix's own scroller.
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	});
});
