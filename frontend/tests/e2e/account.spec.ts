import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { TOTP } from 'otpauth';

// Real backend, fresh database: the tests depend on each other. Either Playwright's own
// (tests/e2e/backend.sh, at the domain's root), or the real containers under their base
// path (tools/test-e2e-stack.sh: E2E_BASE_URL, E2E_SETUP_TOKEN). Paths are relative to
// the base URL ('login', not '/login'), so they work in both.
test.describe.configure({ mode: 'serial' });

interface Account {
	username: string;
	password: string;
	totpSecret: string;
}
const admin: Account = { username: 'admin', password: 'correct horse battery', totpSecret: '' };
const kenji: Account = { username: 'kenji', password: "kenji's long password", totpSecret: '' };
let inviteLink = '';

const code = (account: Account) => new TOTP({ secret: account.totpSecret }).generate();

function setupToken(): string {
	if (process.env.E2E_SETUP_TOKEN) return process.env.E2E_SETUP_TOKEN;
	const match = readFileSync('.e2e/server.log', 'utf8').match(/Setup token: (\S+)/);
	if (!match) throw new Error('No setup token in .e2e/server.log');
	return match[1];
}

async function fillLogin(page: Page, account: Account, password = account.password) {
	await page.goto('login');
	await page.getByLabel('Username').fill(account.username);
	await page.getByLabel('Password').fill(password);
	await page.getByLabel('Authenticator code').fill(account.totpSecret ? code(account) : '123456');
	await page.getByRole('button', { name: 'Log in' }).click();
}

async function logIn(page: Page, account = admin) {
	await fillLogin(page, account);
	await expect(page.getByText('Logged in as')).toBeVisible();
}

async function openMenu(page: Page) {
	await page.getByRole('button', { name: 'User menu' }).click();
	return page.getByRole('menu');
}

async function logOut(page: Page) {
	await (await openMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
	await expect(page).toHaveURL('login');
}

/** Fill the account + authenticator steps of the wizard; return the TOTP secret. */
async function createAccount(page: Page, password: string): Promise<string> {
	await page.getByLabel('Password (at least').fill(password);
	await page.getByLabel('Confirm password').fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();

	const secret = (await page.locator('code.secret').textContent()) ?? '';
	expect(secret).toMatch(/^[A-Z2-7]{32}$/);
	// As copied from an authenticator app: "123 456".
	const typed = new TOTP({ secret }).generate();
	await page.getByLabel('Authenticator code').fill(`${typed.slice(0, 3)} ${typed.slice(3)}`);
	await page.getByRole('button', { name: 'Create' }).click();
	return secret;
}

test('setup wizard creates the admin account', async ({ page }) => {
	await page.goto('./');
	await expect(page).toHaveURL('setup');

	await page.getByLabel('Setup token').fill(setupToken());
	await page.getByRole('button', { name: 'Continue' }).click();
	admin.totpSecret = await createAccount(page, admin.password);

	// Builds the whole database (schema, catalogue, admin): more than 5 s on a busy CI runner.
	await expect(page.getByText('Video Ninja is ready')).toBeVisible({ timeout: 30_000 });
});

test('setup is closed afterwards', async ({ request }) => {
	const res = await request.post('api/setup/verify', { data: { token: 'anything' } });
	expect(res.status()).toBe(404);
});

test('media requests reach the backend (as nginx does in production)', async ({ request }) => {
	// Not logged in: the app's 401 (JSON), not a 404 page from the frontend server.
	const res = await request.get('media/segment/1/thumbnail');
	expect(res.status()).toBe(401);
	expect(await res.json()).toEqual({ code: 'auth.not_logged_in', detail: 'Not logged in', params: {} });
});

test('wrong password is refused', async ({ page }) => {
	await fillLogin(page, admin, 'wrong password!');
	await expect(page.getByRole('alert')).toBeVisible();
	await expect(page).toHaveURL('login');
});

test('log in, then log out from the user menu', async ({ page }) => {
	await logIn(page);
	await logOut(page);

	// The session is gone on the server too.
	await page.goto('./');
	await expect(page).toHaveURL('login');
});

test('user menu: Profile first, Accesses and Options for admins, About, Log out last', async ({ page }) => {
	await logIn(page);
	const menu = await openMenu(page);
	await expect(menu.getByRole('menuitem')).toHaveText(['Profile', 'Accesses', 'Options', 'About', 'Log out']);
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
});

test('About: the version of the database the server runs on', async ({ page }) => {
	await logIn(page);
	await (await openMenu(page)).getByRole('menuitem', { name: 'About' }).click();
	await expect(page.getByText('Database version 7', { exact: true })).toBeVisible(); // db.EXPECTED_VERSION
	await expect(page.getByText('this release ships')).toHaveCount(0);
});

test('profile: change the display name', async ({ page }) => {
	await logIn(page);
	await (await openMenu(page)).getByRole('menuitem', { name: 'Profile' }).click();
	const section = page.getByRole('region', { name: 'Display name' });
	await section.getByLabel('Name').fill('Sensei');
	await section.getByRole('button', { name: 'Save name' }).click();
	await expect(section.getByRole('status')).toHaveText('Name saved.');

	await page.getByRole('link', { name: 'Video Ninja' }).click();
	await expect(page.getByText('Logged in as Sensei')).toBeVisible();
});

test('profile: change the password', async ({ page }) => {
	await logIn(page);
	await page.goto('profile');
	const section = page.getByRole('region', { name: 'Password' });
	const newPassword = 'another long passphrase';

	await section.getByLabel('Current password').fill('wrong password!');
	await section.getByLabel(/^New password/).fill(newPassword);
	await section.getByLabel('Confirm new password').fill(newPassword);
	await section.getByRole('button', { name: 'Change password' }).click();
	await expect(section.getByRole('alert')).toHaveText('Wrong current password.');

	await section.getByLabel('Current password').fill(admin.password);
	await section.getByRole('button', { name: 'Change password' }).click();
	await expect(section.getByRole('status')).toContainText('Password changed');
	admin.password = newPassword;

	await logOut(page);
	await logIn(page);
});

test('profile: replace the authenticator', async ({ page }) => {
	await logIn(page);
	await page.goto('profile');
	const section = page.getByRole('region', { name: 'Authenticator' });
	await section.getByRole('button', { name: 'Set up a new authenticator' }).click();

	const newSecret = (await section.locator('code.secret').textContent()) ?? '';
	expect(newSecret).toMatch(/^[A-Z2-7]{32}$/);
	expect(newSecret).not.toBe(admin.totpSecret);
	await section.getByLabel('Code from the new app').fill(new TOTP({ secret: newSecret }).generate());
	await section.getByLabel('Current password').fill(admin.password);
	await section.getByRole('button', { name: 'Confirm' }).click();
	await expect(section.getByRole('status')).toContainText('Authenticator replaced');
	admin.totpSecret = newSecret;

	await logOut(page);
	await logIn(page);
});

test('accesses: nobody in a group at first; the admin joins senpai (every entitlement)', async ({ page }) => {
	await logIn(page);
	await (await openMenu(page)).getByRole('menuitem', { name: 'Accesses' }).click();
	await expect(page).toHaveURL('accesses');
	// The seeded groups and what they give; no member.
	const groups = page.getByRole('region', { name: 'Groups' });
	await expect(groups.getByRole('listitem')).toHaveText([
		/^guest\s*0 member/,
		/^kohai\s*0 member/,
		/^senpai\s*0 member/
	]);
	const matrix = page.getByRole('region', { name: 'Entitlements' });
	for (const [group, given] of [
		// The four copyrights to read, then the four to download.
		['senpai', [true, true, true, true, true, true, true, true]],
		['kohai', [true, true, false, false, false, false, false, false]],
		['guest', [true, true, false, false, false, false, false, false]]
	] as const) {
		const boxes = matrix.getByRole('row', { name: new RegExp(`^${group}`) }).getByRole('checkbox');
		for (const [i, checked] of given.entries()) await expect(boxes.nth(i)).toBeChecked({ checked });
	}
	const mine = page.getByRole('button', { name: `Groups of ${admin.username}` });
	await expect(mine).toHaveText('No group');
	await mine.click();
	await page
		.getByRole('group', { name: `Groups of ${admin.username}` })
		.getByRole('checkbox', { name: 'senpai' })
		.check();
	await page.keyboard.press('Escape');
	await expect(mine).toHaveText('senpai');
	await expect(groups.getByRole('listitem').last()).toHaveText(/^senpai\s*1 member/);
	await page.reload();
	await expect(mine).toHaveText('senpai');
});

test('user management: create a user and get the invitation link', async ({ page, baseURL }) => {
	await logIn(page);
	await (await openMenu(page)).getByRole('menuitem', { name: 'Accesses' }).click();
	await expect(page).toHaveURL('accesses');

	await page.getByLabel('Username').fill(kenji.username);
	await page.getByLabel('Role').selectOption({ label: 'User' });
	await page.getByRole('button', { name: 'Create' }).click();

	inviteLink = await page.getByLabel('Invitation link', { exact: true }).inputValue();
	// The app's address (with its base path) + register#<token>.
	const register = new URL('register', baseURL).href.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
	expect(inviteLink).toMatch(new RegExp(`^${register}#[\\w-]{40,}$`));
	const row = page.getByRole('row', { name: /kenji/ });
	await expect(row).toContainText('Invitation pending');
	await expect(row.getByRole('button', { name: 'Copy invite link' })).toBeVisible();
	await expect(row.getByRole('button', { name: 'Reset account' })).toHaveCount(0);
});

test('an invited user without password and TOTP cannot log in', async ({ page }) => {
	for (const password of ['', "kenji's long password", 'x'.repeat(12)]) {
		await page.goto('login');
		await page.getByLabel('Username').fill(kenji.username);
		await page.getByLabel('Password').fill(password || 'something');
		await page.getByLabel('Authenticator code').fill('123456');
		await page.getByRole('button', { name: 'Log in' }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page).toHaveURL('login');
	}
});

test('the invitation link opens the registration wizard', async ({ page }) => {
	await page.goto(inviteLink);
	await expect(page.getByText('Username: kenji')).toBeVisible();
	await expect(page).toHaveURL('register'); // token removed from the address bar
	kenji.totpSecret = await createAccount(page, kenji.password);
	await expect(page.getByText('Your account is ready')).toBeVisible();

	// Single use (opened afresh, as from an e-mail).
	await page.goto('about:blank');
	await page.goto(inviteLink);
	await expect(page.getByRole('alert')).toHaveText('This invitation link is invalid or has expired.');
});

test('a user without user management access sees no menu entry and gets 403', async ({ page }) => {
	await logIn(page, kenji);
	const menu = await openMenu(page);
	await expect(menu.getByRole('menuitem')).toHaveText(['Profile', 'About', 'Log out']);

	await page.goto('accesses');
	await expect(page).toHaveURL('./');
	expect((await page.request.get('api/admin/users')).status()).toBe(403);
	expect((await page.request.post('api/admin/users', { data: { username: 'evil', role: 'admin' } })).status()).toBe(
		403
	);
});

test('user management: another role from the drop-down, applied at the user’s next request', async ({
	page,
	browser
}) => {
	// kenji logged in on his own page, before and after: the same session throughout.
	const own = await browser.newContext({ baseURL: test.info().project.use.baseURL, ignoreHTTPSErrors: true });
	const theirs = await own.newPage();
	await logIn(theirs, kenji);
	const upload = theirs.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Upload' });
	await expect(upload).toHaveCount(0);
	expect((await theirs.request.get('api/uploads/limits')).status()).toBe(403);

	await logIn(page);
	await page.goto('accesses');
	await expect(page.getByRole('row', { name: /admin/ }).getByRole('combobox')).toHaveCount(0); // not one's own
	const role = page.getByRole('row', { name: /kenji/ }).getByRole('combobox', { name: 'Role of kenji' });
	await expect(role).toHaveValue('user');
	await role.selectOption({ label: 'Uploader' });
	await expect(role).toBeEnabled();
	await page.reload(); // saved in the database
	await expect(role).toHaveValue('uploader');

	await theirs.reload();
	await expect(upload).toBeVisible();
	expect((await theirs.request.get('api/uploads/limits')).status()).toBe(200);

	await role.selectOption({ label: 'User' }); // as before, for the tests after this one
	await expect(role).toBeEnabled();
	await expect.poll(async () => (await theirs.request.get('api/uploads/limits')).status()).toBe(403);
	await own.close();
});

test('user management: reset a registered account', async ({ page }) => {
	await logIn(page);
	await page.goto('accesses');
	const row = page.getByRole('row', { name: /kenji/ });
	await expect(row).toContainText('Registered');
	// Own account: no reset button; only its groups.
	const own = page.getByRole('row', { name: /admin/ }).getByRole('button');
	await expect(own).toHaveCount(1);
	await expect(own).toHaveAccessibleName(/^Groups of /);

	page.once('dialog', (dialog) => dialog.accept());
	await row.getByRole('button', { name: 'Reset account' }).click();
	await expect(row).toContainText('Invitation pending');
	await expect(page.getByLabel('Invitation link', { exact: true })).toHaveValue(/\/register#/);

	// The old credentials no longer work.
	await logOut(page);
	await fillLogin(page, kenji);
	await expect(page.getByRole('alert')).toBeVisible();
});

test('comments: add, edit and delete my own, saved in the database', async ({ page }) => {
	page.on('dialog', (d) => d.accept());
	await logIn(page);
	await page.goto('schools/gyokko/taijutsu/jo_ryaku/koku');
	const comments = page.locator('.comment');
	await expect(page.getByText('No comments yet.')).toBeVisible();

	await page.getByRole('button', { name: 'Add a comment' }).click();
	await page.getByPlaceholder('Your comment').fill('Très bien, 二回目');
	await page.getByLabel('Language of the comment').selectOption({ label: 'Français' });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(comments).toHaveCount(1);
	await page.reload(); // stored by the server
	await expect(comments).toHaveText([/Sensei.*Très bien, 二回目/]); // display name set by the profile test
	await expect(comments.getByRole('img', { name: 'Language: Français' })).toBeVisible();
	await expect(comments).not.toContainText('(edited)');

	// Times are kept to the second: an edit within the same second as the
	// creation would not be told apart ("(edited)").
	await page.waitForTimeout(1100);
	await comments.getByRole('button', { name: 'Edit' }).click();
	await comments.getByPlaceholder('Your comment').fill('Encore mieux');
	await comments.getByRole('button', { name: 'Save' }).click();
	await page.reload();
	await expect(comments).toHaveText([/Encore mieux.*/]);
	await expect(comments).toContainText('(edited)');

	await comments.getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByText('No comments yet.')).toBeVisible();
	await page.reload();
	await expect(page.getByText('No comments yet.')).toBeVisible();
});

/** Kenji in a browser of his own (the admin's page stays open), registered from a new invitation link. */
async function kenjiRegistered(page: Page, browser: Browser, baseURL?: string): Promise<Page> {
	const row = page.getByRole('row', { name: /kenji/ });
	await expect(row).toContainText('Invitation pending');
	await row.getByRole('button', { name: 'Copy invite link' }).click();
	const link = await page.getByLabel('Invitation link', { exact: true }).inputValue();
	expect(link).toMatch(/\/register#/);

	const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, locale: 'en-US' });
	const kenjiPage = await context.newPage();
	await kenjiPage.goto(link);
	kenji.totpSecret = await createAccount(kenjiPage, kenji.password);
	await expect(kenjiPage.getByText('Your account is ready')).toBeVisible();
	await logIn(kenjiPage, kenji);
	return kenjiPage;
}

test('user management: deactivate a user, then reactivate them', async ({ page, browser, baseURL }) => {
	page.on('dialog', (d) => d.accept());
	await logIn(page);
	await page.goto('accesses');
	const kenjiPage = await kenjiRegistered(page, browser, baseURL);
	await page.reload();
	const row = page.getByRole('row', { name: /kenji/ });
	await expect(row).toContainText('Registered');

	await row.getByRole('button', { name: 'Deactivate account' }).click();
	await expect(row).toContainText('Deactivated');
	await expect(row.getByRole('button', { name: 'Deactivate account' })).toHaveCount(0);
	await page.reload(); // stored by the server
	await expect(row).toContainText('Deactivated');

	// Logged out everywhere, and the credentials are gone.
	await kenjiPage.reload();
	await expect(kenjiPage).toHaveURL('login');
	await fillLogin(kenjiPage, kenji);
	await expect(kenjiPage.getByRole('alert')).toBeVisible();
	await kenjiPage.context().close();

	// Reactivate: a new invitation link, the account registered again.
	await row.getByRole('button', { name: 'Reactivate (new invitation link)' }).click();
	await expect(page.getByLabel('Invitation link', { exact: true })).toHaveValue(/\/register#/);
	await expect(row).toContainText('Invitation pending');
	const again = await kenjiRegistered(page, browser, baseURL);
	await again.context().close();
});

test('user management: delete a user, their comments kept', async ({ page, browser, baseURL }) => {
	page.on('dialog', (d) => d.accept());
	await logIn(page);
	await page.goto('accesses');
	// Back to an invitation (the previous test left kenji registered), then registered again.
	await page.getByRole('row', { name: /kenji/ }).getByRole('button', { name: 'Reset account' }).click();
	const kenjiPage = await kenjiRegistered(page, browser, baseURL);

	await kenjiPage.goto('schools/gyokko/taijutsu/jo_ryaku/koku');
	await kenjiPage.getByRole('button', { name: 'Add a comment' }).click();
	await kenjiPage.getByPlaceholder('Your comment').fill('Written by kenji');
	await kenjiPage.getByRole('button', { name: 'Save' }).click();
	await expect(kenjiPage.locator('.comment')).toHaveText([/kenji.*Written by kenji/]);

	await page.reload();
	await page.getByRole('row', { name: /kenji/ }).getByRole('button', { name: 'Delete user' }).click();
	await expect(page.getByRole('row', { name: /kenji/ })).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('row', { name: /kenji/ })).toHaveCount(0);

	// Logged out, and gone.
	await kenjiPage.reload();
	await expect(kenjiPage).toHaveURL('login');
	await fillLogin(kenjiPage, kenji);
	await expect(kenjiPage.getByRole('alert')).toBeVisible();
	await kenjiPage.context().close();

	// The comment stays, by a deleted user.
	await page.goto('schools/gyokko/taijutsu/jo_ryaku/koku');
	await expect(page.locator('.comment')).toHaveText([/a deleted user.*Written by kenji/]);
});

// The admin's final credentials (changed by the profile tests), for tests/stack.
test.afterAll(() => {
	mkdirSync('.e2e', { recursive: true });
	writeFileSync('.e2e/admin.json', JSON.stringify(admin));
});
