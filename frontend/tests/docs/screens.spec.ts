import { chromium, expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { TOTP } from 'otpauth';
import { credentialPost, loggedIn, type Account } from '../accounts';
import { pageBox } from '../viewer';
import { ADMIN, BOOK, CLIPS, DOCS, IMAGES, KOKU_PAGE, loadState, NEW_CLIP, PLAYER, type State } from './docs';

// The user guide's screenshots (docs/user-guide/images/<name>.png), on the content of
// content.spec.ts. Chromium has no H.265: the published clips and videos are answered with the
// sample WebM they were encoded from (page.route; the service worker is blocked).
test.describe.configure({ mode: 'serial' });

let state: State;
const PHONE = { width: 390, height: 844 };
type Clip = { x: number; y: number; width: number; height: number };

test.beforeAll(() => {
	state = loadState();
});

/** Logged in as `who`, the media answered with the sample clips. */
async function as(browser: Browser, who: Account, viewport = { width: 1280, height: 800 }): Promise<Page> {
	const context = await loggedIn(browser, who);
	await serveClips(context);
	const page = await context.newPage();
	await page.setViewportSize(viewport);
	return page;
}

/** The published clips and videos: their sample WebM (a segment's clip cut at its times, once). */
async function serveClips(context: BrowserContext) {
	const byId = Object.fromEntries(Object.entries(state.videos).map(([file, id]) => [id, file]));
	const catalog: { segments: { id: number; video: number; begin_s: number; end_s: number }[] } = await (
		await context.request.get('api/catalog')
	).json();
	const segments = new Map(catalog.segments.map((s) => [s.id, s]));
	const webm = (path: string) => ({ status: 200, contentType: 'video/webm', body: readFileSync(path) });
	await context.route(/\/media\/segment\/(\d+)$/, (route) => {
		const s = segments.get(Number(/(\d+)$/.exec(route.request().url())![1]))!;
		const cut = `${DOCS}/clips/segment-${s.id}.webm`;
		if (!existsSync(cut)) {
			const source = `${DOCS}/clips/${byId[s.video]}`;
			const times = ['-ss', `${s.begin_s}`, '-to', `${s.end_s}`];
			execFileSync('ffmpeg', [
				'-loglevel',
				'error',
				'-y',
				'-i',
				source,
				...times,
				'-c:v',
				'libvpx-vp9',
				'-deadline',
				'realtime',
				'-b:v',
				'500k',
				cut
			]);
		}
		return route.fulfill(webm(cut));
	});
	await context.route(/\/media\/video\/(\d+)$/, (route) =>
		route.fulfill(webm(`${DOCS}/clips/${byId[Number(/(\d+)$/.exec(route.request().url())![1])]}`))
	);
}

/** A user the screens create, removed first when an earlier run left it (the screens can run again). */
async function forget(admin: Page, username: string) {
	const users: { id: number; username: string }[] = await (await admin.request.get('api/admin/users')).json();
	const old = users.find((u) => u.username === username);
	if (old) expect((await admin.request.delete(`api/admin/users/${old.id}`)).status()).toBe(204);
}

/** A screenshot of the page (or of one part), once images are loaded and animations done. */
async function shot(page: Page, name: string, options: { fullPage?: boolean; target?: Locator; clip?: Clip } = {}) {
	await page.waitForLoadState('networkidle');
	// Every picture loaded, those below the fold too (lazy ones would never load for a full page).
	await page.evaluate(() =>
		Promise.race([
			new Promise((done) => setTimeout(done, 10_000)),
			Promise.all(
				Array.from(document.images).map((i) => {
					i.loading = 'eager';
					return i.complete ? null : new Promise((done) => i.addEventListener('load', done, { once: true }));
				})
			)
		])
	);
	await page.waitForTimeout(300);
	const path = `${IMAGES}/${name}.png`;
	if (options.target) await options.target.screenshot({ path, animations: 'disabled' });
	else await page.screenshot({ path, fullPage: options.fullPage, clip: options.clip, animations: 'disabled' });
}

test('logging in and registering', async ({ page, browser }) => {
	await page.goto('login');
	await page.getByLabel('Username').fill('sam');
	await page.getByLabel('Password').fill('••••••••••••');
	await shot(page, 'login');

	// An invitation: the link the admin sends, opened by the new user.
	const admin = await as(browser, ADMIN);
	await forget(admin, 'kim');
	const invite = await admin.request.post('api/admin/users', { data: { username: 'kim', role: 'user' } });
	const { token } = await invite.json();
	await page.goto(`register#${token}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.getByLabel('Display name').fill('Kim Lee');
	await shot(page, 'register-account');
	await page.getByLabel('Password (at least').fill('kim’s long password');
	await page.getByLabel('Confirm password').fill('kim’s long password');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.locator('code.secret')).toBeVisible();
	await shot(page, 'register-authenticator');
	await admin.context().close();
});

test('the catalogue: schools, categories, sections, techniques', async ({ browser }) => {
	const page = await as(browser, state.users.sam);
	await page.goto('schools');
	await shot(page, 'schools', { fullPage: true });
	await page.goto('schools/gyokko');
	await shot(page, 'school');
	await page.goto('schools/gyokko/taijutsu/jo_ryaku');
	await shot(page, 'section', { fullPage: true });
	await page.goto('schools/kukishinden/buki');
	await shot(page, 'weapons', { fullPage: true });
	await page.goto(KOKU_PAGE);
	await expect(page.getByRole('button', { name: /^Play the segment/ }).first()).toBeVisible();
	await shot(page, 'technique', { fullPage: true });

	await page
		.getByRole('button', { name: /^Play the segment/ })
		.first()
		.click();
	const player = page.getByRole('dialog');
	await expect(player.locator('video')).toBeVisible();
	await expect.poll(() => player.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1);
	await player.locator('video').evaluate((v: HTMLVideoElement) => v.pause());
	await shot(page, 'player');
	await page.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Add a comment' }).click();
	await page.keyboard.type('Does anyone have the same technique filmed from the other side?');
	await shot(page, 'comment-form', {
		target: page.locator('section', { has: page.getByRole('heading', { name: 'Comments' }) })
	});

	await page.context().close();
});

test('offline use', async () => {
	// Chromium registers no service worker served with the preview's self-signed certificate
	// without this flag (as the PWA tests): a browser of its own, the other screens have none.
	const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] });
	// The config blocks service workers in every context: this one allows them. Saved, not played:
	// the real clips (with context.route on, Chromium would never activate the service worker).
	const context = await browser.newContext({
		serviceWorkers: 'allow',
		baseURL: test.info().project.use.baseURL,
		ignoreHTTPSErrors: true
	});
	const who = state.users.sam;
	const login = await credentialPost(context.request, 'api/auth/login', () => ({
		username: who.username,
		password: who.password,
		totp_code: new TOTP({ secret: who.totpSecret }).generate()
	}));
	expect(login.status()).toBe(200);
	const page = await context.newPage();
	await page.goto('schools/gyokko/taijutsu/jo_ryaku');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload();
	await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
	const koku = page.locator('.catalog-card', { hasText: 'Koku' }).getByRole('button', { name: /^Download/ });
	await koku.click();
	await expect(page.getByRole('button', { name: /^Remove from this device/ }).first()).toBeVisible({ timeout: 60_000 });
	await shot(page, 'offline');
	await browser.close();
});

test('the menus, the language, a phone', async ({ browser }) => {
	const page = await as(browser, ADMIN);
	await page.goto('schools');
	await page.getByRole('button', { name: 'User menu' }).click();
	await shot(page, 'user-menu', { clip: { x: 780, y: 0, width: 500, height: 330 } });
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: /^Language/ }).click();
	await shot(page, 'language-menu', { clip: { x: 780, y: 0, width: 500, height: 200 } });
	await page.getByRole('menuitemradio', { name: 'Français' }).click();
	await page.goto(KOKU_PAGE);
	await expect(page.getByRole('heading', { name: 'Commentaires' })).toBeVisible();
	await shot(page, 'technique-french');
	await page.getByRole('button', { name: /^Langue/ }).click();
	await page.getByRole('menuitemradio', { name: 'English' }).click();
	await page.context().close();

	const phone = await as(browser, state.users.sam, PHONE);
	await phone.goto(KOKU_PAGE);
	await shot(phone, 'phone-technique');
	await phone.context().close();
	const manager = await as(browser, state.users.aiko, PHONE); // several pages: the menu folds
	await manager.goto('schools');
	await manager.getByRole('navigation', { name: 'Main navigation' }).getByRole('button').click();
	await shot(manager, 'phone-menu', { clip: { x: 0, y: 0, width: PHONE.width, height: 420 } });
	await manager.context().close();
});

test('the search', async ({ browser }) => {
	const page = await as(browser, ADMIN);
	await page.goto('schools');
	const box = page.getByRole('combobox', { name: /Search/ });
	await box.click();
	await box.fill('koku');
	await expect(page.getByRole('listbox')).toBeVisible();
	await shot(page, 'search-box');
	await page.goto('search?q=keto');
	await expect(page.getByRole('status').first()).toBeVisible();
	await shot(page, 'search', { fullPage: true });
	await page.context().close();
});

test('books', async ({ browser }) => {
	const page = await as(browser, ADMIN);
	await page.goto('books');
	await shot(page, 'books');
	await page.getByRole('button', { name: 'Filter and sort' }).click();
	await shot(page, 'books-filter');
	await page.goto(`books/${state.book}`);
	await pageBox(page);
	await shot(page, 'book-viewer');
	await page.context().close();
});

test('videos', async ({ browser }) => {
	const page = await as(browser, state.users.aiko);
	await page.goto('videos');
	await page
		.locator('details.section')
		.evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
	await shot(page, 'videos', { fullPage: true });
	await page.getByRole('button', { name: /^Filter and sort/ }).click();
	await shot(page, 'videos-filter');
	await page.goto(`videos/${state.videos[CLIPS[0].file]}`);
	await expect(page.locator(PLAYER).first()).toBeVisible();
	await page.waitForTimeout(3_000); // the film strip
	await shot(page, 'video-editor');
	await shot(page, 'video-segment', { target: page.locator('article').first() });
	await page.context().close();
});

test('upload', async ({ browser }) => {
	const page = await as(browser, state.users.aiko);
	await page.goto('upload');
	await shot(page, 'upload', { fullPage: true });
	await page.getByLabel('Video file').setInputFiles(`${DOCS}/clips/${NEW_CLIP}`);
	await expect(page.locator(PLAYER)).toBeVisible();
	await page.waitForTimeout(4_000); // the film strip
	await page.getByRole('slider', { name: 'Timeline' }).scrollIntoViewIfNeeded();
	const strip = (await page.getByRole('slider', { name: 'Timeline' }).boundingBox())!;
	const y = strip.y + strip.height / 2;
	await page.mouse.move(strip.x + strip.width * 0.1, y); // a drag across the film strip: a segment
	await page.mouse.down();
	await page.mouse.move(strip.x + strip.width * 0.25, y, { steps: 3 });
	await page.mouse.move(strip.x + strip.width * 0.4, y, { steps: 3 });
	await page.mouse.up();
	const segment = page.getByRole('article', { name: 'Segment 1' });
	await expect(segment).toBeVisible();
	const details = page.getByRole('region', { name: 'Video details' });
	await details.getByLabel('Copyright', { exact: true }).selectOption('kanninkan');
	await segment.getByLabel('School').selectOption('gyokko');
	await segment.getByLabel('Scroll or form').selectOption('gyokko.taijutsu.jo_ryaku');
	await segment.getByRole('combobox', { name: 'Technique', exact: true }).selectOption('gyokko.taijutsu.jo_ryaku.keto');
	await segment.getByLabel('Performer').selectOption({ label: 'Ren Mori' });
	await shot(page, 'upload-editor', { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1850 } });

	await page.goto('upload');
	const batch = page.getByRole('region', { name: 'Import several videos' });
	await batch.getByLabel('Add videos').setInputFiles([`${DOCS}/clips/${NEW_CLIP}`]);
	await batch.getByLabel('Copyright', { exact: true }).selectOption('kanninkan');
	await shot(page, 'mass-import', { target: batch });

	// Another book (the sample one is published already: a duplicate would be refused).
	const printer = await page.context().newPage();
	await printer.setContent(BOOK.html.replaceAll('Gyokko Ryu', 'Kukishinden Ryu'));
	writeFileSync(`${DOCS}/notes-on-kukishinden-ryu.pdf`, await printer.pdf({ format: 'A5', printBackground: true }));
	await printer.close();
	await page.getByLabel('Choose a PDF file').setInputFiles(`${DOCS}/notes-on-kukishinden-ryu.pdf`);
	await expect(page.getByRole('img', { name: 'First page of the book' })).toBeVisible({ timeout: 20_000 });
	await shot(page, 'upload-book', { target: page.getByRole('region', { name: 'Upload a book' }) });
	await page.goto('upload/codecs');
	await shot(page, 'codecs');
	await page.context().close();
});

test('profile, about, change log', async ({ browser }) => {
	const page = await as(browser, state.users.sam);
	await page.goto('profile');
	await shot(page, 'profile', { fullPage: true });
	await page.goto('about');
	await shot(page, 'about');
	await page.goto('about/changelog');
	await shot(page, 'changelog');
	await page.context().close();
});

test('administration: accesses, options', async ({ browser }) => {
	const page = await as(browser, ADMIN);
	await forget(page, 'mika');
	await page.goto('accesses');
	await shot(page, 'accesses', { fullPage: true });
	const created = page.getByRole('region', { name: 'New user' });
	await created.getByLabel('Username').fill('mika');
	await created.getByRole('button', { name: 'Create' }).click();
	await expect(page.getByLabel('Invitation link', { exact: true })).toBeVisible();
	await shot(page, 'accesses-invitation', { target: created });
	const groups = page.getByRole('button', { name: 'Groups of noa' });
	await groups.click();
	const box = (await groups.boundingBox())!; // in view: the click scrolled to it
	await shot(page, 'accesses-groups', { clip: { x: box.x - 480, y: box.y - 190, width: 800, height: 260 } });
	await page.keyboard.press('Escape');

	await page.goto('options');
	await shot(page, 'options');
	await page.locator('details.tag summary', { hasText: 'Location' }).click();
	await shot(page, 'options-tag', { fullPage: true });
	await page.goto('options');
	await page.locator('summary', { hasText: 'Kote Kudaki' }).click();
	await shot(page, 'options-proposal', { fullPage: true });
	await page.context().close();
});
