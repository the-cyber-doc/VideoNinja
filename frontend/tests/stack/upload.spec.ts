import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { TOTP } from 'otpauth';

// The real containers only (tools/test-e2e-stack.sh), after tests/e2e: what Playwright's
// own backend can't show. An upload through nginx and tusd, encoded by the encoder
// container, its clip cut by nginx's mp4 module, the thumbnails made by the encoder.
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000); // the encoding, on a slow machine

const KOKU = 'gyokko.taijutsu.jo_ryaku.koku';
const CLIP = 'tests/fixtures/clip.webm'; // 4 s, VP9: encoded to H.265 by the encoder
const PLAYER = 'video:not([aria-hidden="true"])'; // not the editor's hidden measuring video

interface Segment {
	id: number;
	video: number;
	technique: string;
	begin_s: number;
	end_s: number;
}

let segment: Segment;

async function logIn(page: Page) {
	// Left by tests/e2e/account.spec.ts: its last password and authenticator.
	const admin = JSON.parse(readFileSync('.e2e/admin.json', 'utf8'));
	await page.goto('login');
	await page.getByLabel('Username').fill(admin.username);
	await page.getByLabel('Password').fill(admin.password);
	await page.getByLabel('Authenticator code').fill(new TOTP({ secret: admin.totpSecret }).generate());
	await page.getByRole('button', { name: 'Log in' }).click();
	await expect(page.getByText('Logged in as')).toBeVisible();
}

async function segments(page: Page): Promise<Segment[]> {
	const res = await page.request.get('api/catalog');
	expect(res.status()).toBe(200);
	return (await res.json()).segments ?? [];
}

test('health: nginx, the API, the database, the encoder and tusd answer', async ({ request }) => {
	const res = await request.get('health');
	expect(res.status()).toBe(200);
	expect(await res.json()).toEqual({ status: 'ok', database: 'ok', encoder: 'ok', tusd: 'ok' });
});

test('upload: through tusd, encoded by the encoder, published', async ({ page }) => {
	await logIn(page);
	await page.goto('upload');
	await page.getByLabel('Video file').setInputFiles(CLIP);
	await expect(page.locator(PLAYER)).toBeVisible();

	// One segment: drag across the timeline, 10 to 60 % of 4 s.
	const slider = page.getByRole('slider', { name: 'Timeline' });
	await slider.scrollIntoViewIfNeeded();
	const box = (await slider.boundingBox())!;
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + box.width * 0.1, y);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.35, y, { steps: 3 });
	await page.mouse.move(box.x + box.width * 0.6, y, { steps: 3 });
	await page.mouse.up();
	const first = page.getByRole('article', { name: 'Segment 1' });
	await first.getByLabel('School').selectOption('gyokko');
	await first.getByLabel('Scroll or form').selectOption('gyokko.taijutsu.jo_ryaku');
	await first.getByLabel('Technique').selectOption(KOKU);
	await first.getByLabel('Performer').selectOption({ label: 'Add a performer…' });
	await first.getByPlaceholder("Performer's name").fill('Stack Test');
	await first.getByRole('button', { name: 'Add' }).first().click();
	await page.getByRole('checkbox', { name: /All the segments have been created/ }).check();
	const details = page.getByRole('region', { name: 'Video details' });
	await details.getByLabel('Copyright', { exact: true }).selectOption('standard');
	await details.getByLabel('URL', { exact: true }).fill('https://www.youtube.com/watch?v=stack');
	await page.getByRole('button', { name: 'Proceed' }).click();
	await expect(page.getByRole('status')).toContainText('Uploaded.', { timeout: 60_000 });

	// Queued, encoded, published: "My uploads" follows it.
	const mine = page.getByRole('heading', { name: 'My uploads' }).locator('..');
	await expect(mine.getByText('Published')).toBeVisible({ timeout: 200_000 });

	// In the catalogue: rebuilt by the API as soon as the encoder has published it.
	const published = async () => (await segments(page)).filter((s) => s.technique === KOKU);
	await expect.poll(async () => (await published()).length, { timeout: 15_000 }).toBe(1);
	segment = (await published())[0];
	expect(segment).toMatchObject({ begin_s: 0, end_s: 3 }); // whole seconds, begin down, end up
});

test('the segment plays: its clip cut by nginx, its thumbnail served', async ({ page }) => {
	await logIn(page);
	const thumbnail = await page.request.get(`media/segment/${segment.id}/thumbnail`);
	expect(thumbnail.status()).toBe(200);
	expect(thumbnail.headers()['content-type']).toBe('image/jpeg');

	await page.goto('schools/gyokko/taijutsu/jo_ryaku/koku');
	const clip = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith(`/media/segment/${segment.id}`));
	await page
		.getByRole('button', { name: /Play the segment/ })
		.first()
		.click();
	const response = await clip;
	expect(response.status()).toBeLessThan(300);
	expect(response.headers()['content-type']).toBe('video/mp4');
	const video = page.getByRole('dialog').locator('video');
	// The 3 s clip, not the whole video (4 s): nginx cut it at the segment's keyframes.
	await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(2.5);
	expect(await video.evaluate((v: HTMLVideoElement) => v.duration)).toBeLessThan(3.6);
	await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2); // playing
});

test("a segment's link opens its video's page, on that segment (the admin manages videos)", async ({ page }) => {
	await logIn(page);
	await page.goto('schools/gyokko/taijutsu/jo_ryaku/koku');
	const link = page.locator(`li[data-id="${segment.id}"]`).getByRole('link', { name: 'Open in its video' });
	const href = `videos/${segment.video}?segment=${segment.id}`;
	await expect(link).toHaveAttribute('href', new RegExp(`/${href.replace('?', '\\?')}$`)); // under the base path
	await link.click();
	await expect(page).toHaveURL(href);
	// Its Videos page, through nginx. Playwright's Chromium cannot play the encoded H.265,
	// so the selected segment and the seek are checked by tests/mocked/videos.spec.ts.
	await expect(page.locator('.about .filename')).toHaveText('clip.webm');
});

test('a segment added on the Videos page gets its thumbnail from the encoder', async ({ page }) => {
	await logIn(page);
	const annotations = await (await page.request.get(`api/videos/${segment.video}/annotations`)).json();
	// As chosen at the upload.
	expect(annotations).toMatchObject({ copyright: 'standard', url: 'https://www.youtube.com/watch?v=stack' });
	const kept = annotations.segments.map(({ created_by: _, ...s }: Record<string, unknown>) => s);
	const saved = await page.request.put(`api/videos/${segment.video}/annotations`, {
		data: {
			all_segments_done: true,
			copyright: annotations.copyright,
			url: annotations.url,
			tags: annotations.tags,
			segments: [...kept, { begin_s: 3, end_s: 4, technique: KOKU, performer: kept[0].performer, tags: [] }]
		}
	});
	expect(saved.status()).toBe(200);
	const added = (await saved.json()).segments.find((s: Segment) => s.begin_s === 3);

	// Until the encoder has made it, the segment shows its video's thumbnail.
	const videoThumbnail = await (await page.request.get(`media/video/${segment.video}/thumbnail`)).body();
	await expect
		.poll(
			async () => {
				const res = await page.request.get(`media/segment/${added.id}/thumbnail`);
				return res.status() === 200 && !(await res.body()).equals(videoThumbnail);
			},
			{ timeout: 60_000 }
		)
		.toBe(true);
});

test('mass import: several videos in two picks, tagged alike, uploaded, encoded and published', async ({ page }) => {
	await logIn(page);
	await page.goto('upload');
	const batch = page.getByRole('region', { name: 'Import several videos' });
	// Their own files: no other spec uploads them (the Videos and search specs' lists stay exact).
	await batch.getByLabel('Add videos').setInputFiles('tests/fixtures/batch-a.webm');
	await batch.getByLabel('Add videos').setInputFiles('tests/fixtures/batch-b.webm');
	await batch.getByLabel('Add a tag').selectOption({ label: 'Year' });
	await batch.getByLabel('A year, e.g. 2024').fill('2025');
	await batch.getByRole('button', { name: 'Add', exact: true }).click();
	await batch.getByLabel('Copyright', { exact: true }).selectOption('none');
	await batch.getByRole('button', { name: 'Process (2)' }).click();
	await expect(batch.getByRole('status')).toContainText('2 video(s) uploaded', { timeout: 60_000 });

	// Queued, encoded one after the other, published: "My uploads" follows them.
	const mine = page.getByRole('heading', { name: 'My uploads' }).locator('..');
	for (const name of ['batch-a.webm', 'batch-b.webm']) {
		const row = mine.getByRole('listitem').filter({ hasText: name });
		await expect(row.getByText('Published')).toBeVisible({ timeout: 200_000 });
	}

	// Without segments (added later, on the Videos page), with the tags chosen.
	const videos = (await (await page.request.get('api/videos')).json()) as {
		original_filename: string;
		segment_count: number;
		all_segments_done: boolean;
		copyright: string | null;
		url: string | null;
		tags: { id: string; value?: string | null }[];
	}[];
	const imported = videos
		.filter((v) => v.original_filename.startsWith('batch-'))
		.map(({ original_filename, segment_count, all_segments_done, copyright, url, tags }) => ({
			original_filename,
			segment_count,
			all_segments_done,
			copyright,
			url,
			tags
		}))
		.sort((a, b) => a.original_filename.localeCompare(b.original_filename));
	const tagged = {
		segment_count: 0,
		all_segments_done: false,
		copyright: 'none', // the batch's
		url: null,
		tags: [{ id: 'year', value: '2025' }]
	};
	expect(imported).toEqual([
		{ original_filename: 'batch-a.webm', ...tagged },
		{ original_filename: 'batch-b.webm', ...tagged }
	]);
});

test('Test local codecs: the samples served by nginx, the page runs its tests', async ({ page }) => {
	test.setTimeout(240_000);
	// Static files of the frontend: public, with their media types (nginx's mime.types).
	for (const [file, type] of [
		['h264-aac.mp4', 'video/mp4'],
		['h265-aac.mp4', 'video/mp4'],
		['h265-10bit-aac.mp4', 'video/mp4'],
		['av1-opus.mp4', 'video/mp4'],
		['vp8-vorbis.webm', 'video/webm'],
		['vp9-opus.webm', 'video/webm'],
		['av1-opus.webm', 'video/webm']
	]) {
		const res = await page.request.get(`format-samples/${file}`);
		expect(res.status(), file).toBe(200);
		expect(res.headers()['content-type'], file).toBe(type);
	}

	await logIn(page);
	await page.goto('upload');
	await page.getByRole('link', { name: 'Test local codecs' }).click();
	await expect(page).toHaveURL(/upload\/codecs$/);
	await page.getByRole('button', { name: 'Run the tests' }).click();
	await expect(page.getByRole('button', { name: 'Run the tests' })).toBeEnabled({ timeout: 200_000 });
	// Playwright's Chromium decodes, plays and encodes H.264 + AAC (not H.265: no such codecs in it).
	await expect(page.locator('table.decoding tr[data-id="h264-aac"] td').first()).toHaveText('120/120');
	await expect(page.locator('table.encoding tr[data-id="mp4-h264-aac"] td').first()).toHaveText(
		'yes (120 frames read back)'
	);
});

test('Options: a tag value in use cannot be removed, nor its tag deleted', async ({ page }) => {
	page.on('dialog', (d) => d.accept());
	await logIn(page);
	const annotations = await (await page.request.get(`api/videos/${segment.video}/annotations`)).json();
	const kept = annotations.segments.map(({ created_by: _, ...s }: Record<string, unknown>) => s);
	const saved = await page.request.put(`api/videos/${segment.video}/annotations`, {
		data: {
			all_segments_done: true,
			copyright: annotations.copyright,
			tags: [{ id: 'source', value: 'youtube' }],
			segments: kept
		}
	});
	expect(saved.status()).toBe(200);

	await page.goto('options');
	const source = page.locator('details.tag', { has: page.locator('summary', { hasText: 'Source' }) });
	await expect(source.locator('summary')).toContainText('uses: 1');
	await source.locator('summary').click();
	await source.getByRole('button', { name: 'Remove the value youtube' }).click();
	await source.getByRole('button', { name: 'Save' }).click();
	await expect(source.getByRole('alert')).toHaveText(
		'The value youtube cannot be removed: videos or segments use it (1).'
	);
	await source.getByRole('button', { name: 'Discard the changes' }).click();
	await source.getByRole('button', { name: 'Delete the tag' }).click();
	await expect(source.getByRole('alert')).toHaveText('source cannot be deleted: videos or segments use it (1).');
});

// Last: they use up this address's request budget.
test('a write from another origin is refused, through nginx', async ({ page }) => {
	await logIn(page);
	const name = { data: { name: 'From elsewhere' } };
	const elsewhere = await page.request.post('api/profile/name', {
		...name,
		headers: { 'Sec-Fetch-Site': 'cross-site' }
	});
	expect(elsewhere.status()).toBe(403);
	const evil = await page.request.post('api/profile/name', { ...name, headers: { Origin: 'https://evil.example' } });
	expect(evil.status()).toBe(403);
});

test('a burst of login requests is cut by nginx (429, Retry-After), before the app', async ({ request }) => {
	// Invalid bodies: answered 422 by the app at once, no password checked, nothing counted
	// by its throttling. Over the credentials' rate and burst, nginx answers itself.
	const answers = await Promise.all(Array.from({ length: 60 }, () => request.post('api/auth/login', { data: {} })));
	const limited = answers.filter((r) => r.status() === 429);
	expect(limited.length).toBeGreaterThan(20);
	expect(answers.filter((r) => r.status() === 422).length).toBeLessThanOrEqual(40);
	expect(await limited[0].json()).toEqual({
		code: 'rate_limited',
		detail: 'Too many requests',
		params: {}
	});
	expect(limited[0].headers()['retry-after']).toBe('5');
});
