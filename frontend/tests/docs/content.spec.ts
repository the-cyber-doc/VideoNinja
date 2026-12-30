import { expect, test, type Browser, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { loggedIn, register, type Account } from '../accounts';
import { drag, pageBox } from '../viewer';
import { ADMIN, BOOK, CLIPS, DOCS, PEOPLE, PLAYER, saveState, TECH, type State } from './docs';

// The user guide's sample content, made through the app as people would (not a test): users of
// every kind, videos uploaded on the upload page then encoded by the encoder, their segments,
// tags and copyright, a book uploaded and annotated in the viewer, comments, a proposed technique.
test.describe.configure({ mode: 'serial' });

const state: State = { users: {}, videos: {}, book: 0, annotations: [] };
let admin: Page;

/** Uploaded as a video without technique (its segments are defined below, through the API). */
async function upload(page: Page, file: string) {
	await page.goto('upload');
	await page.getByLabel('Video file').setInputFiles(`${DOCS}/clips/${file}`);
	await expect(page.locator(PLAYER)).toBeVisible();
	await page.getByLabel('This video does not contain any technique segment').check();
	const details = page.getByRole('region', { name: 'Video details' });
	await details.getByLabel('Copyright', { exact: true }).selectOption('kanninkan');
	await page.getByRole('button', { name: 'Proceed' }).click();
	await expect(page.getByRole('status')).toContainText('Uploaded.', { timeout: 60_000 });
}

async function as(browser: Browser, who: Account): Promise<Page> {
	return (await loggedIn(browser, who)).newPage();
}

test('users, groups, performers, a proposed technique', async ({ browser }) => {
	admin = await as(browser, ADMIN);
	expect((await admin.request.post('api/profile/name', { data: { name: 'Hiro Sato' } })).status()).toBe(200);
	const users: { id: number; username: string }[] = await (await admin.request.get('api/admin/users')).json();
	const groups: { id: number; name: string }[] = await (await admin.request.get('api/admin/groups')).json();
	const senpai = groups.find((g) => g.name === 'senpai')!.id;
	const me = users.find((u) => u.username === ADMIN.username)!.id;
	expect((await admin.request.put(`api/admin/users/${me}/groups`, { data: { groups: [senpai] } })).status()).toBe(204);
	for (const p of PEOPLE) {
		state.users[p.username] = await register(admin.request, p.username, p.role, p.name, p.groups);
	}
	// Invited, not registered yet: the Accesses page shows "invited".
	expect((await admin.request.post('api/admin/users', { data: { username: 'lee', role: 'user' } })).status()).toBe(201);
	for (const name of ['Aiko Tanaka', 'Ren Mori']) {
		const res = await admin.request.post('api/performers', { data: { name } });
		expect(res.status()).toBe(201);
		state.performers = { ...state.performers, [name]: (await res.json()).id };
	}
	const proposal = await admin.request.post('api/catalog/proposals', {
		data: {
			school: { id: 'gyokko' },
			category: { id: 'taijutsu' },
			section: { id: 'gyokko.taijutsu.jo_ryaku' },
			technique: { new: { kanji: '', romaji: 'Kote Kudaki' } }
		}
	});
	expect(proposal.status()).toBe(201);
});

test('videos uploaded, encoded and published; their segments, tags and copyright', async ({ browser }) => {
	const aiko = await as(browser, state.users.aiko);
	const ren = await as(browser, state.users.ren);
	for (const [i, clip] of CLIPS.entries()) await upload(i % 2 ? ren : aiko, clip.file);
	await aiko.context().close();
	await ren.context().close();

	type Listed = { id: number; original_filename: string };
	const published = async (): Promise<Listed[]> => (await admin.request.get('api/videos')).json();
	await expect
		.poll(async () => (await published()).length, { timeout: 280_000, intervals: [3_000] })
		.toBe(CLIPS.length);
	for (const v of await published()) state.videos[v.original_filename] = v.id;

	const performer = state.performers!;
	for (const clip of CLIPS) {
		const saved = await admin.request.put(`api/videos/${state.videos[clip.file]}/annotations`, {
			data: {
				all_segments_done: clip.segments.length > 0 && !clip.inProgress,
				copyright: clip.copyright,
				url: clip.url ?? '',
				tags: clip.tags,
				segments: clip.segments.map(([technique, begin_s, end_s, who]) => ({
					technique,
					begin_s,
					end_s,
					performer: performer[who],
					tags: clip.tags.filter((t) => t.id === 'location')
				}))
			}
		});
		expect(saved.status(), clip.file).toBe(200);
	}
	// The catalogue snapshot (rebuilt a moment later) has the segments, the encoder their thumbnails.
	await expect
		.poll(async () => ((await (await admin.request.get('api/catalog')).json()).segments ?? []).length, {
			timeout: 60_000
		})
		.toBe(CLIPS.reduce((n, c) => n + c.segments.length, 0));
});

test('comments on a technique', async ({ browser }) => {
	const sam = await as(browser, state.users.sam);
	const comments: [Page, string][] = [
		[sam, 'At 0:20 the step back is much deeper than I thought: keep the weight on the back foot.'],
		[admin, 'Good point. Practise it slowly first, then add the strike.']
	];
	for (const [page, text] of comments) {
		const res = await page.request.post(`api/techniques/${TECH.koku}/comments`, { data: { text, lang: 'en' } });
		expect(res.status()).toBe(201);
	}
	await sam.context().close();
});

test('a book: made here, uploaded, published, highlighted and annotated', async ({ page }) => {
	// The sample book itself: an A5 PDF printed by Chromium (420 × 595 pt), text at known places.
	const pdf = await page.context().newPage();
	await pdf.setContent(BOOK.html);
	writeFileSync(`${DOCS}/${BOOK.file}`, await pdf.pdf({ format: 'A5', printBackground: true }));
	await pdf.close();

	await page.context().addCookies(await admin.context().cookies());
	await page.goto('upload');
	await page.getByLabel('Choose a PDF file').setInputFiles(`${DOCS}/${BOOK.file}`);
	await expect(page.getByRole('img', { name: 'First page of the book' })).toBeVisible({ timeout: 20_000 });
	await page.getByLabel('Title', { exact: true }).fill(BOOK.title);
	await page.getByLabel('As written', { exact: true }).uncheck();
	await page.getByLabel('Family name').fill('Sato');
	await page.getByLabel('Given name').fill('Hiro');
	await page.getByLabel('Date', { exact: true }).fill('2024');
	const form = page.getByRole('region', { name: 'Upload a book' });
	await form.getByLabel('Copyright', { exact: true }).selectOption('standard');
	await page.getByRole('button', { name: 'Upload', exact: true }).click();
	await expect(page.getByText('Uploaded: the book is published')).toBeVisible({ timeout: 60_000 });
	type Book = { id: number; status: string; has_text: boolean; original_filename: string };
	const book = async () =>
		((await (await admin.request.get('api/books')).json()) as Book[]).find((b) => b.original_filename === BOOK.file);
	await expect.poll(async () => (await book())?.status, { timeout: 60_000 }).toBe('published');
	await expect.poll(async () => (await book())?.has_text, { timeout: 30_000 }).toBe(true);
	state.book = (await book())!.id;

	// A highlight (Select, then Annotate) and a region (Create region, then Annotate), as a person.
	await page.setViewportSize({ width: 1280, height: 1600 }); // the whole page in view: the drags stay on it
	await page.goto(`books/${state.book}`);
	const box = await pageBox(page);
	const pt = box.width / 420;
	const annotate = page.getByRole('button', { name: 'Annotate', exact: true });
	const [x0, y, x1] = BOOK.highlight;
	await drag(page, [box.x + x0 * pt, box.y + y * pt], [box.x + x1 * pt, box.y + y * pt]);
	await annotate.click();
	const listed = async (): Promise<{ id: number; kind: string; has_image: boolean }[]> =>
		(await admin.request.get(`api/books/${state.book}/annotations`)).json();
	await expect.poll(async () => (await listed()).length, { timeout: 15_000 }).toBe(1);
	await page.getByRole('button', { name: 'Create region' }).click();
	const [rx0, ry0, rx1, ry1] = BOOK.region;
	await drag(page, [box.x + rx0 * pt, box.y + ry0 * pt], [box.x + rx1 * pt, box.y + ry1 * pt]);
	await annotate.click();
	await expect.poll(async () => (await listed()).length, { timeout: 15_000 }).toBe(2);
	await expect
		.poll(async () => (await listed()).find((a) => a.kind === 'region')?.has_image, { timeout: 60_000 })
		.toBe(true);
	const [text, region] = [
		(await listed()).find((a) => a.kind === 'text')!,
		(await listed()).find((a) => a.kind === 'region')!
	];
	const notes = [
		[text.id, { technique: TECH.koku, note: 'The principle behind Koku: compare with the video at 0:12.' }],
		[region.id, { technique: TECH.keto, note: 'The diagram of the footwork.' }]
	] as const;
	for (const [id, change] of notes) {
		expect((await admin.request.patch(`api/book-annotations/${id}`, { data: change })).status()).toBe(200);
	}
	state.annotations = [text.id, region.id];
});

test.afterAll(async () => {
	if (admin) saveState(state);
});
