import { expect, test, type Browser, type BrowserContext, type Cookie, type Page } from '@playwright/test';
import { admin, loggedIn, register } from '../accounts';

// The real containers only (tools/test-e2e-stack.sh), project "entitlements": after every other
// spec (it changes the copyrights of their videos and books). Each video and book is given one of
// the four copyrights (a fourth book uploaded here, so that each has one); then a user per
// entitlement, in a group giving only that one, gets exactly what falls under it: the catalogue's
// segments, the Videos and Books lists, the media, the technique's book notes, the full-text
// search. A user in no group sees the schools and techniques, nothing attached to them.
test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

const COPYRIGHTS = ['none', 'kanninkan', 'kacem_zoughari', 'standard'];
const BOOK = 'tests/fixtures/book-entitled.pdf'; // 1 page: "The Entitled Scroll"
const KOKU = 'gyokko.taijutsu.jo_ryaku.koku';
const KOKU_PAGE = '/schools/gyokko/taijutsu/jo_ryaku/koku';

interface Video {
	id: number;
	copyright: string | null;
}
interface Book {
	id: number;
	status: string;
	copyright: string | null;
	original_filename: string;
	reference: object;
	tags: object[];
}

let adminCookies: Cookie[] = [];
/** The copyright given to each video and book: {id: copyright}. */
const videoCopyright: Record<number, string> = {};
const bookCopyright: Record<number, string> = {};
/** What the admin (senpai: every entitlement) sees: the catalogue's segments by video, the KOKU notes by book. */
let segmentsOf: Record<number, number[]> = {};
let notesOf: Record<number, number[]> = {};

test.beforeAll(async ({ browser }) => {
	const context = await loggedIn(browser, admin());
	adminCookies = await context.cookies();
	await context.close();
});

test.beforeEach(async ({ context }) => {
	await context.addCookies(adminCookies);
});

const json = async <T>(page: Page, path: string): Promise<T> => (await page.request.get(path)).json();

test('every copyright given to some videos and books', async ({ page }) => {
	// A fourth book (the other specs leave three), so that each copyright has one.
	await page.goto('upload');
	await page.getByLabel('Choose a PDF file').setInputFiles(BOOK);
	await expect(page.getByLabel('Title', { exact: true })).toHaveValue('The Entitled Scroll', { timeout: 20_000 });
	await page.getByLabel('As written', { exact: true }).uncheck();
	await page.getByLabel('Family name').fill('Sato');
	await page.getByLabel('Given name').fill('Hana');
	await page.getByLabel('Date', { exact: true }).fill('2026');
	await page
		.getByRole('region', { name: 'Upload a book' })
		.getByLabel('Copyright', { exact: true })
		.selectOption('standard');
	await page.getByRole('button', { name: 'Upload', exact: true }).click();
	await expect(page.getByText('Uploaded: the book is published')).toBeVisible({ timeout: 60_000 });
	await expect
		.poll(async () => (await json<Book[]>(page, 'api/books')).filter((b) => b.status === 'published').length, {
			timeout: 60_000
		})
		.toBeGreaterThanOrEqual(4);

	// Round-robin: video or book number i gets copyright i % 4.
	const videos = (await json<Video[]>(page, 'api/videos')).sort((a, b) => a.id - b.id);
	expect(videos.length).toBeGreaterThanOrEqual(4);
	for (const [i, video] of videos.entries()) {
		const copyright = COPYRIGHTS[i % 4];
		const annotations = await json<Record<string, unknown>>(page, `api/videos/${video.id}/annotations`);
		const r = await page.request.put(`api/videos/${video.id}/annotations`, { data: { ...annotations, copyright } });
		expect(r.status(), await r.text()).toBe(200);
		videoCopyright[video.id] = copyright;
	}
	const books = (await json<Book[]>(page, 'api/books')).sort((a, b) => a.id - b.id);
	for (const [i, book] of books.entries()) {
		const copyright = COPYRIGHTS[i % 4];
		const data = { copyright, reference: book.reference, tags: book.tags };
		expect((await page.request.put(`api/books/${book.id}`, { data })).status()).toBe(200);
		bookCopyright[book.id] = copyright;
	}
	for (const copyright of COPYRIGHTS) {
		expect(Object.values(videoCopyright)).toContain(copyright);
		expect(Object.values(bookCopyright)).toContain(copyright);
	}

	// What the admin sees (every entitlement), once the catalogue is rebuilt.
	const segmentCount = async () => ((await json<{ segments: unknown[] }>(page, 'api/catalog')).segments ?? []).length;
	await expect.poll(segmentCount).toBeGreaterThan(0);
	const catalog = await json<{ segments: { id: number; video: number }[] }>(page, 'api/catalog');
	segmentsOf = {};
	for (const s of catalog.segments) (segmentsOf[s.video] ??= []).push(s.id);
	notesOf = {};
	for (const n of await json<{ id: number; book_id: number }[]>(page, `api/techniques/${KOKU}/book-notes`)) {
		(notesOf[n.book_id] ??= []).push(n.id);
	}
	expect(Object.keys(notesOf).length).toBeGreaterThan(0); // books.spec and search.spec annotate Koku
});

/** A user (role content_mgmt: the Videos and Books pages) in these groups, logged in. */
async function member(browser: Browser, page: Page, username: string, groups: string[]): Promise<BrowserContext> {
	return loggedIn(browser, await register(page.request, username, 'content_mgmt', undefined, groups));
}

for (const entitlement of COPYRIGHTS) {
	test(`the entitlement ${entitlement}: its videos and books only`, async ({ browser, page }) => {
		// A group giving only this entitlement (the matrix saved whole: the others' rows kept).
		const group = `only ${entitlement}`;
		const created = await page.request.post('api/admin/groups', { data: { name: group } });
		expect(created.status()).toBe(201);
		const id = (await created.json()).id;
		const matrix = await json<{ group: number; entitlements: string[] }[]>(page, 'api/admin/group-entitlements');
		const rows = matrix.map((row) => (row.group === id ? { group: id, entitlements: [entitlement] } : row));
		expect((await page.request.put('api/admin/group-entitlements', { data: rows })).status()).toBe(204);

		const context = await member(browser, page, `ent_${entitlement}_${Date.now() % 100000}`, [group]);
		const user = await context.newPage();
		const videos = Object.keys(videoCopyright)
			.map(Number)
			.filter((v) => videoCopyright[v] === entitlement);
		const books = Object.keys(bookCopyright)
			.map(Number)
			.filter((b) => bookCopyright[b] === entitlement);

		expect((await json<Video[]>(user, 'api/videos')).map((v) => v.id).sort()).toEqual(videos.sort());
		expect((await json<Book[]>(user, 'api/books')).map((b) => b.id).sort()).toEqual(books.sort());
		const catalog = await json<{ segments?: { id: number; video: number }[] }>(user, 'api/catalog');
		expect((catalog.segments ?? []).map((s) => s.id).sort()).toEqual(videos.flatMap((v) => segmentsOf[v] ?? []).sort());
		const notes = await json<{ id: number }[]>(user, `api/techniques/${KOKU}/book-notes`);
		expect(notes.map((n) => n.id).sort()).toEqual(books.flatMap((b) => notesOf[b] ?? []).sort());

		for (const v of Object.keys(videoCopyright).map(Number)) {
			const ok = videoCopyright[v] === entitlement ? 200 : 404;
			expect((await user.request.get(`api/videos/${v}/annotations`)).status(), `video ${v}`).toBe(ok);
			expect((await user.request.get(`media/video/${v}/thumbnail`)).status(), `video ${v}`).toBe(ok);
			for (const s of segmentsOf[v] ?? []) {
				expect((await user.request.get(`media/segment/${s}/thumbnail`)).status(), `segment ${s}`).toBe(ok);
			}
		}
		for (const b of Object.keys(bookCopyright).map(Number)) {
			const ok = bookCopyright[b] === entitlement ? 200 : 404;
			expect((await user.request.get(`api/books/${b}`)).status(), `book ${b}`).toBe(ok);
			expect((await user.request.get(`media/book/${b}`)).status(), `book ${b}`).toBe(ok);
			expect((await user.request.get(`api/books/${b}/annotations`)).status(), `book ${b}`).toBe(ok);
		}

		// Reading only: the viewer gets the PDF, nothing is saved (the link, the browser opening it).
		expect(books.length).toBeGreaterThan(0);
		const navigate = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
		for (const b of books) {
			expect((await json<Book & { downloadable: boolean }>(user, `api/books/${b}`)).downloadable).toBe(false);
			const denied = await user.request.get(`media/book/${b}/download`);
			expect([denied.status(), (await denied.json()).code]).toEqual([403, 'book.download_denied']);
			expect((await user.request.get(`media/book/${b}`, { headers: navigate })).status()).toBe(403);
		}
		// The copyright's download entitlement too (the matrix saved whole; recomputed in the background).
		const both = rows.map((row) =>
			row.group === id ? { group: id, entitlements: [entitlement, `download_${entitlement}`] } : row
		);
		expect((await page.request.put('api/admin/group-entitlements', { data: both })).status()).toBe(204);
		for (const b of books) {
			await expect
				.poll(async () => (await json<Book & { downloadable: boolean }>(user, `api/books/${b}`)).downloadable)
				.toBe(true);
			const saved = await user.request.get(`media/book/${b}/download`);
			expect(saved.status()).toBe(200);
			expect(saved.headers()['content-type']).toBe('application/pdf');
			expect(saved.headers()['content-disposition']).toMatch(/^attachment/);
			expect((await saved.body()).subarray(0, 5).toString()).toBe('%PDF-');
			expect((await user.request.get(`media/book/${b}`, { headers: navigate })).status()).toBe(200);
		}
		// Another copyright's books: still unknown, the download included.
		for (const b of Object.keys(bookCopyright)
			.map(Number)
			.filter((b) => !books.includes(b))) {
			expect((await user.request.get(`media/book/${b}/download`)).status(), `book ${b}`).toBe(404);
		}

		await context.close();
	});
}

test('a user in no group: the schools and techniques, no video, segment, book nor book note', async ({
	browser,
	page
}) => {
	const context = await member(browser, page, `nobody_${Date.now() % 100000}`, []);
	const user = await context.newPage();
	const catalog = await json<{ schools: unknown[]; techniques: unknown[]; segments?: unknown[] }>(user, 'api/catalog');
	expect(catalog.schools.length).toBeGreaterThan(0);
	expect(catalog.techniques.length).toBeGreaterThan(0);
	expect(catalog.segments ?? []).toEqual([]);
	expect(await json(user, 'api/videos')).toEqual([]);
	expect(await json(user, 'api/books')).toEqual([]);
	expect(await json(user, `api/techniques/${KOKU}/book-notes`)).toEqual([]);
	const found = await json<{ pages: unknown[]; annotations: unknown[] }>(user, 'api/search?q=quokka');
	expect([found.pages, found.annotations]).toEqual([[], []]);
	for (const v of Object.keys(segmentsOf).map(Number)) {
		for (const s of segmentsOf[v]) expect((await user.request.get(`media/segment/${s}`)).status()).toBe(404);
	}

	// The technique's page: its name and place, no segment to play, no note from a book.
	await user.goto(KOKU_PAGE.slice(1));
	await expect(user.getByRole('heading', { level: 1 })).toContainText('Koku');
	await expect(user.getByRole('button', { name: /^Play the segment/ })).toHaveCount(0);
	await expect(user.getByRole('article', { name: 'An annotation from a book' })).toHaveCount(0);
	await expect(user.getByRole('heading', { name: 'In the books' })).toHaveCount(0);
	await context.close();
});
