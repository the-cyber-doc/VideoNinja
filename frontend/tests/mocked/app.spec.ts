import { expect, test, type Page } from '@playwright/test';
import { routeAccesses } from '../accesses';

// The API is faked: these tests check the pages only, in Chromium and WebKit.
const ADMIN = {
	username: 'admin',
	name: 'Sensei',
	role: 'admin',
	role_name: 'Admin',
	access: ['segment', 'user_mgmt']
};
const USER = { username: 'kenji', name: null, role: 'user', role_name: 'User', access: ['segment'] };

async function loggedInAs(page: Page, user: object) {
	await page.route('/api/setup/status', (r) => r.fulfill({ json: { initialized: true } }));
	await page.route('/api/auth/me', (r) => r.fulfill({ json: user }));
	await routeAccesses(page);
}

test('menu without user management access', async ({ page }) => {
	await loggedInAs(page, USER);
	await page.goto('/');
	await expect(page.getByText('Logged in as kenji')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0); // only in the menu

	await page.getByRole('button', { name: 'User menu' }).click();
	await expect(page.getByRole('menuitem')).toHaveText(['Profile', 'About', 'Log out']);
	// Click outside closes it.
	await page.getByText('Logged in as').click();
	await expect(page.getByRole('menu')).toBeHidden();
});

test.describe('in Tokyo', () => {
	test.use({ timezoneId: 'Asia/Tokyo' });

	test('API calls send the timezone, for the dates the server writes', async ({ page }) => {
		await loggedInAs(page, USER);
		const me = page.waitForRequest('/api/auth/me');
		await page.goto('/');
		expect((await me).headers()['time-zone']).toBe('Asia/Tokyo');
	});
});

test('menu with user management access', async ({ page }) => {
	await loggedInAs(page, ADMIN);
	await page.goto('/');
	await page.getByRole('button', { name: 'User menu' }).click();
	await expect(page.getByRole('menuitem')).toHaveText(['Profile', 'Accesses', 'About', 'Log out']);
});

test('menu with the options access: Options below Accesses', async ({ page }) => {
	await loggedInAs(page, { ...ADMIN, access: ['segment', 'user_mgmt', 'options'] });
	await page.goto('/');
	await page.getByRole('button', { name: 'User menu' }).click();
	await expect(page.getByRole('menuitem')).toHaveText(['Profile', 'Accesses', 'Options', 'About', 'Log out']);
});

test('About: the app, its version and build, the database version, links and copyright', async ({ page }) => {
	await loggedInAs(page, USER);
	await page.route('/api/about', (r) => r.fulfill({ json: { db_version: 1, db_schema: 1 } }));
	await page.goto('/');
	await page.getByRole('button', { name: 'User menu' }).click();
	await page.getByRole('menuitem', { name: 'About' }).click();
	await expect(page).toHaveURL('/about');

	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { name: 'About' })).toBeVisible();
	await expect(main.getByText('Video Ninja')).toBeVisible();
	// Set by the build: the release (CI on a tag) or "dev"; the commit, "-dirty" with local changes.
	await expect(main.getByText(/^Version (dev|\d+\.\d+\.\d+)$/)).toBeVisible();
	await expect(main.getByText(/^Build ([0-9a-f]{7}(-dirty)?|unknown) of \w{3} \d+, \d{4}$/)).toBeVisible();
	await expect(main.getByText('Database version 1', { exact: true })).toBeVisible();
	await expect(main.getByText('this release ships')).toHaveCount(0);

	for (const [name, href] of [
		['Source code on GitHub', 'https://github.com/the-cyber-doc/VideoNinja'],
		['Docker images on Docker Hub', 'https://hub.docker.com/u/thecyberdoc'],
		['Licensed under the GNU GPL v3', 'https://github.com/the-cyber-doc/VideoNinja/blob/main/LICENSE']
	]) {
		const link = main.getByRole('link', { name });
		await expect(link).toHaveAttribute('href', href);
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
	}
	await expect(main.getByText(`© ${new Date().getUTCFullYear()} the-cyber-doc`)).toBeVisible();
});

test('About: a database older than the release says so; in French', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('lang', 'fr'));
	await loggedInAs(page, USER);
	await page.route('/api/about', (r) => r.fulfill({ json: { db_version: 1, db_schema: 2 } }));
	await page.goto('/about');
	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { name: 'À propos' })).toBeVisible();
	await expect(main.getByText('Version de la base de données 1')).toBeVisible();
	await expect(main.getByText('(cette version fournit la version 2)')).toBeVisible();
	await expect(main.getByRole('link', { name: 'Code source sur GitHub' })).toBeVisible();
});

test('About offline: the database version is unknown, the rest is there', async ({ page }) => {
	await loggedInAs(page, USER);
	await page.route('/api/about', (r) => r.abort());
	await page.goto('/about');
	await expect(page.getByText('Database version —')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Source code on GitHub' })).toBeVisible();
});

for (const [device, use] of [
	['on a computer', { viewport: { width: 1280, height: 800 } }],
	['on a phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]
] as const) {
	test.describe(`the change log ${device}`, () => {
		test.use(use);

		test('opened from About: every release, newest first, grouped by kind; this build marked', async ({ page }) => {
			await loggedInAs(page, USER);
			await page.route('/api/about', (r) => r.fulfill({ json: { db_version: 7, db_schema: 7 } }));
			await page.goto('/about');
			await page.getByRole('link', { name: "What's new: the change log" }).click();
			await expect(page).toHaveURL('/about/changelog');
			const main = page.getByRole('main');
			await expect(main.getByRole('heading', { level: 1 })).toHaveText('Change log');
			const versions = await main.getByRole('heading', { level: 2 }).allTextContents();
			// A development build shows what is not released yet first; a release starts at its own version.
			const released = versions.filter((v) => v !== 'Not released yet');
			expect(released.at(-1)).toBe('Version 0.0.1');
			expect(released).toContain('Version 0.0.14');
			const numbers = released.map((v) => v.replace('Version ', '').split('.').map(Number));
			for (let i = 1; i < numbers.length; i++) {
				const [a, b] = [numbers[i - 1], numbers[i]];
				expect(a[0] * 1e6 + a[1] * 1e3 + a[2]).toBeGreaterThan(b[0] * 1e6 + b[1] * 1e3 + b[2]);
			}
			await expect(main.getByText('This version')).toHaveCount(1);
			const installed = main.getByRole('region').filter({ hasText: 'This version' });
			await expect(installed.getByRole('heading', { level: 2 })).toHaveText(versions[0]);

			const first = main.getByRole('region', { name: 'Version 0.0.1', exact: true });
			await expect(first.locator('time')).toHaveAttribute('datetime', '2026-10-23');
			await expect(first.locator('time')).toHaveText('October 23, 2026');
			await expect(first.getByRole('heading', { level: 3 })).toHaveText(['Added']);
			await expect(first.getByRole('listitem').first()).toContainText('First release');
			const fourteen = main.getByRole('region', { name: 'Version 0.0.14', exact: true });
			await expect(fourteen.getByRole('heading', { level: 3 })).toHaveText(['Added', 'Changed']);

			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
				page.viewportSize()!.width
			);
			await main.getByRole('link', { name: 'About' }).click();
			await expect(page).toHaveURL('/about');
		});
	});
}

test('the change log in French, also offline (built into the app)', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('lang', 'fr'));
	await loggedInAs(page, USER);
	let asked = false;
	await page.route('**/changelog*.json', (r) => ((asked = true), r.abort()));
	await page.goto('/about/changelog');
	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { level: 1 })).toHaveText('Journal des modifications');
	const first = main.getByRole('region', { name: 'Version 0.0.1', exact: true });
	await expect(first.locator('time')).toHaveText('23 octobre 2026');
	await expect(first.getByRole('heading', { level: 3 })).toHaveText(['Ajouts']);
	await expect(first.getByRole('listitem').first()).toContainText('Première version');
	await expect(
		main.getByRole('region', { name: 'Version 0.0.7', exact: true }).getByRole('heading', { level: 3 })
	).toHaveText(['Ajouts', 'Modifications', 'Sécurité']);
	expect(asked).toBe(false); // no request: part of the page's code
});

test('the Accesses page is not reachable without access, not even for a moment', async ({ page }) => {
	await loggedInAs(page, USER);
	let listed = false; // the page's API calls: never made without the access
	await page.route('/api/admin/**', (r) => ((listed = true), r.fulfill({ json: [] })));
	// Records whether the page's heading ever appears, before the redirect.
	await page.addInitScript(() => {
		const seen = () => [...document.querySelectorAll('h1')].some((h) => h.textContent === 'Accesses');
		new MutationObserver(() => {
			if (seen()) (window as unknown as { flashed: boolean }).flashed = true;
		}).observe(document, { childList: true, subtree: true });
	});
	await page.goto('/accesses');
	await expect(page).toHaveURL('/');
	expect(await page.evaluate(() => (window as unknown as { flashed?: boolean }).flashed ?? false)).toBe(false);
	expect(listed).toBe(false);
});

test('user list: the role names follow the language (translated by the server)', async ({ page }) => {
	await loggedInAs(page, ADMIN);
	const NAMES: Record<string, string> = { en: 'User', fr: 'Utilisateur' };
	await page.route('/api/admin/roles', (r) =>
		r.fulfill({ json: [{ id: 'user', name: NAMES[r.request().headers()['accept-language']] }] })
	);
	await page.route('/api/admin/users', (r) =>
		r.fulfill({ json: [{ id: 2, username: 'kenji', name: null, role: 'user', groups: [], status: 'registered' }] })
	);
	await page.goto('/accesses');
	const row = page.getByRole('row', { name: /kenji/ });
	await expect(row).toContainText('User');
	await page.getByRole('button', { name: 'Language: English' }).click();
	await page.getByRole('menuitemradio', { name: 'Français' }).click();
	await expect(row).toContainText('Utilisateur'); // loaded again (depends('app:lang'))
});

test('user list: status icons and actions', async ({ page }) => {
	await loggedInAs(page, ADMIN);
	await page.route('/api/admin/roles', (r) =>
		r.fulfill({
			json: [
				{ id: 'admin', name: 'Admin' },
				{ id: 'user', name: 'User' }
			]
		})
	);
	await page.route('/api/admin/users', (r) =>
		r.fulfill({
			json: [
				{ id: 1, username: 'admin', name: 'Sensei', role: 'admin', groups: [], status: 'registered' },
				{ id: 2, username: 'hana', name: 'Hana', role: 'user', groups: [], status: 'registered' },
				{ id: 3, username: 'kenji', name: null, role: 'user', groups: [], status: 'invited' },
				{ id: 4, username: 'taro', name: null, role: 'user', groups: [], status: 'expired' },
				{ id: 5, username: 'jiro', name: null, role: 'user', groups: [], status: 'deactivated' }
			]
		})
	);
	await page.goto('/accesses');

	const row = (name: string) => page.getByRole('row', { name: new RegExp(name) });
	const cell = (name: string) => row(name).getByRole('cell').first();

	// Registered: green check + reset (not for one's own account).
	await expect(cell('hana')).toHaveAttribute('title', 'Registered');
	await expect(cell('hana').locator('svg')).toHaveCount(1);
	await expect(row('hana').getByRole('button', { name: 'Reset account' })).toHaveAttribute('title', 'Reset account');
	await expect(row('admin').getByRole('button')).toHaveText(['No group']); // only one's own groups

	// Invited: no icon + copy link.
	await expect(cell('kenji').locator('svg')).toHaveCount(0);
	await expect(row('kenji').getByRole('button', { name: 'Copy invite link' })).toHaveAttribute(
		'title',
		'Copy invite link'
	);
	await expect(row('kenji').getByRole('button', { name: 'Reset account' })).toHaveCount(0);
	await expect(row('kenji').getByRole('button')).toHaveCount(4); // groups, copy, deactivate, delete

	// Every other user: deactivate and delete too; deactivated: reactivate (a new link) instead.
	for (const name of ['hana', 'taro']) {
		await expect(row(name).getByRole('button', { name: 'Deactivate account' })).toBeVisible();
		await expect(row(name).getByRole('button', { name: 'Delete user' })).toBeVisible();
	}
	await expect(cell('jiro')).toHaveAttribute('title', 'Deactivated');
	await expect(cell('jiro').locator('svg')).toHaveCount(1);
	await expect(row('jiro').getByRole('button', { name: 'Deactivate account' })).toHaveCount(0);
	await expect(row('jiro').getByRole('button', { name: 'Reactivate (new invitation link)' })).toBeVisible();
	await expect(row('jiro').getByRole('button', { name: 'Delete user' })).toBeVisible();

	// Expired: red cross + reset instead of copy.
	await expect(cell('taro')).toHaveAttribute('title', 'Invitation expired');
	await expect(cell('taro').locator('svg')).toHaveCount(1);
	await expect(row('taro').getByRole('button', { name: 'Reset account' })).toBeVisible();
	await expect(row('taro').getByRole('button', { name: 'Copy invite link' })).toHaveCount(0);

	// Copy: the link is shown (and copied when the browser allows it).
	await page.route('/api/admin/users/3/invite', (r) =>
		r.fulfill({ json: { token: 'tok-123', expires_at: '2033-05-18T05:33:20+02:00' } })
	);
	await row('kenji').getByRole('button', { name: 'Copy invite link' }).click();
	await expect(page.getByLabel('Invitation link', { exact: true })).toHaveValue(/\/register#tok-123$/);

	// Reset of an expired invitation: no confirmation needed, new link shown.
	await page.route('/api/admin/users/4/reset', (r) =>
		r.fulfill({ json: { token: 'tok-456', expires_at: '2033-05-18T05:33:20+02:00' } })
	);
	await row('taro').getByRole('button', { name: 'Reset account' }).click();
	await expect(page.getByLabel('Invitation link', { exact: true })).toHaveValue(/\/register#tok-456$/);
});

test('user list: deactivate, reactivate and delete, after confirming', async ({ page }) => {
	await loggedInAs(page, ADMIN);
	let users = [
		{ id: 2, username: 'hana', name: 'Hana', role: 'user', groups: [], status: 'registered' },
		{ id: 3, username: 'kenji', name: null, role: 'user', groups: [], status: 'registered' }
	];
	const sent: string[] = [];
	await page.route('/api/admin/roles', (r) => r.fulfill({ json: [{ id: 'user', name: 'User' }] }));
	await page.route('/api/admin/users', (r) => r.fulfill({ json: users }));
	await page.route('/api/admin/users/*/*', (r) => {
		const path = new URL(r.request().url()).pathname;
		sent.push(`${r.request().method()} ${path}`);
		const id = Number(path.split('/')[4]);
		if (path.endsWith('/deactivate')) {
			users = users.map((u) => (u.id === id ? { ...u, status: 'deactivated' } : u));
			return r.fulfill({ status: 204 });
		}
		users = users.map((u) => (u.id === id ? { ...u, status: 'invited' } : u));
		return r.fulfill({ json: { token: 'tok-789', expires_at: '2033-05-18T05:33:20+02:00' } });
	});
	await page.route('/api/admin/users/*', (r) => {
		const path = new URL(r.request().url()).pathname;
		sent.push(`${r.request().method()} ${path}`);
		users = users.filter((u) => u.id !== Number(path.split('/').pop()));
		return r.fulfill({ status: 204 });
	});
	const dialogs: string[] = [];
	let accept = false;
	page.on('dialog', (d) => (dialogs.push(d.message()), accept ? d.accept() : d.dismiss()));
	await page.goto('/accesses');
	const row = (name: string) => page.getByRole('row', { name: new RegExp(name) });

	// Cancelled: nothing sent.
	await row('hana').getByRole('button', { name: 'Delete user' }).click();
	await row('hana').getByRole('button', { name: 'Deactivate account' }).click();
	expect(sent).toEqual([]);
	expect(dialogs[0]).toContain('Delete hana for good?');
	expect(dialogs[1]).toContain('Deactivate the account of hana?');

	accept = true;
	await row('kenji').getByRole('button', { name: 'Deactivate account' }).click();
	await expect(row('kenji').getByRole('cell').first()).toHaveAttribute('title', 'Deactivated');
	// Reactivate: no confirmation (nothing left to lose), the new link shown.
	await row('kenji').getByRole('button', { name: 'Reactivate (new invitation link)' }).click();
	await expect(page.getByLabel('Invitation link', { exact: true })).toHaveValue(/\/register#tok-789$/);
	await row('hana').getByRole('button', { name: 'Delete user' }).click();
	await expect(row('hana')).toHaveCount(0);
	expect(dialogs).toHaveLength(4);
	expect(sent).toEqual([
		'POST /api/admin/users/3/deactivate',
		'POST /api/admin/users/3/reset',
		'DELETE /api/admin/users/2'
	]);
});

test('user list: a role changed from its drop-down (every role); one’s own role not', async ({ page }) => {
	await loggedInAs(page, ADMIN);
	const ROLES = [
		{ id: 'admin', name: 'Admin' },
		{ id: 'uploader', name: 'Uploader' },
		{ id: 'user', name: 'User' }
	];
	let users = [
		{ id: 1, username: 'admin', name: 'Sensei', role: 'admin', groups: [], status: 'registered' },
		{ id: 2, username: 'hana', name: 'Hana', role: 'user', groups: [], status: 'registered' }
	];
	const sent: { method: string; path: string; body: unknown }[] = [];
	let refuse = false;
	await page.route('/api/admin/roles', (r) => r.fulfill({ json: ROLES }));
	await page.route('/api/admin/users', (r) => r.fulfill({ json: users }));
	await page.route('/api/admin/users/*/role', (r) => {
		const path = new URL(r.request().url()).pathname;
		const body = r.request().postDataJSON() as { role: string };
		sent.push({ method: r.request().method(), path, body });
		if (refuse)
			return r.fulfill({
				status: 422,
				json: { code: 'user.unknown_role', detail: 'Unknown role', params: {} }
			});
		users = users.map((u) => (u.id === 2 ? { ...u, role: body.role } : u));
		return r.fulfill({ status: 204 });
	});
	await page.goto('/accesses');
	const row = (name: string) => page.getByRole('row', { name: new RegExp(name) });

	// One's own role: shown, never a drop-down (the server refuses it anyway).
	await expect(row('admin').getByRole('combobox')).toHaveCount(0);
	await expect(row('admin')).toContainText('Admin');

	// Another user's: every role offered, theirs chosen.
	const role = row('hana').getByRole('combobox', { name: 'Role of hana' });
	await expect(role).toHaveValue('user');
	await expect(role.locator('option')).toHaveText(['Admin', 'Uploader', 'User']);

	await role.selectOption('uploader');
	await expect
		.poll(() => sent)
		.toEqual([{ method: 'PUT', path: '/api/admin/users/2/role', body: { role: 'uploader' } }]);
	await expect(role).toHaveValue('uploader'); // the list loaded again shows it
	await expect(role).toBeEnabled();

	// Refused: said, and the drop-down shows the role the user still has.
	refuse = true;
	await role.selectOption('admin');
	await expect(page.getByRole('alert')).toHaveText('Unknown role.');
	await expect(role).toHaveValue('uploader');
	expect(sent).toHaveLength(2);
});

test('user list in French: the new actions', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('lang', 'fr'));
	await loggedInAs(page, ADMIN);
	await page.route('/api/admin/roles', (r) => r.fulfill({ json: [{ id: 'user', name: 'Utilisateur' }] }));
	await page.route('/api/admin/users', (r) =>
		r.fulfill({ json: [{ id: 5, username: 'jiro', name: null, role: 'user', groups: [], status: 'deactivated' }] })
	);
	await page.goto('/accesses');
	const row = page.getByRole('row', { name: /jiro/ });
	await expect(row.getByRole('cell').first()).toHaveAttribute('title', 'Désactivé');
	await expect(row.getByRole('button', { name: "Réactiver (nouveau lien d'invitation)" })).toBeVisible();
	await expect(row.getByRole('button', { name: "Supprimer l'utilisateur" })).toBeVisible();
	await expect(row.getByRole('combobox', { name: 'Rôle de jiro' })).toHaveValue('user');
});

test('registration with an invalid link explains what to do', async ({ page }) => {
	await page.route('/api/register/verify', (r) =>
		r.fulfill({ status: 404, json: { code: 'invite.invalid', detail: 'Invalid or expired invitation', params: {} } })
	);
	await page.goto('/register#made-up');
	await expect(page.getByRole('alert')).toHaveText('This invitation link is invalid or has expired.');
	await expect(page.getByText('Ask an administrator for a new invitation link.')).toBeVisible();
});
