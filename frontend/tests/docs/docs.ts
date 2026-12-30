// Shared by the user guide's two projects (playwright.docs.config.ts): the sample content and
// what the first project made (IDs), for the second.
import { readFileSync, writeFileSync } from 'node:fs';
import type { Account } from '../accounts';

export const DOCS = '.docs'; // tests/docs/backend.sh's folder (frontend/.docs)
export const IMAGES = '../docs/user-guide/images';
export const PLAYER = 'video:not([aria-hidden="true"])'; // not the editor's hidden measuring video

// tools/make-dev-db.py's public test admin (development and test instances only).
export const ADMIN: Account = {
	username: 'admin',
	password: 'XhvqKL3zKA7S',
	totpSecret: 'J3BFCBSLVAZSG3M7POCBI235XUL35XUQ'
};

export const PEOPLE = [
	{ username: 'aiko', role: 'content_mgmt', name: 'Aiko Tanaka', groups: ['senpai'] },
	{ username: 'ren', role: 'uploader', name: 'Ren Mori', groups: ['senpai'] },
	{ username: 'sam', role: 'user', name: 'Sam Taylor', groups: ['senpai'] },
	{ username: 'noa', role: 'user', name: 'Noa Berger', groups: ['kohai'] }
];

export const TECH = {
	koku: 'gyokko.taijutsu.jo_ryaku.koku',
	keto: 'gyokko.taijutsu.jo_ryaku.keto',
	danshu: 'gyokko.taijutsu.jo_ryaku.danshu',
	hanebi: 'gyokko.taijutsu.jo_ryaku.hanebi',
	chudan: 'kukishinden.buki.rokushakubo.shoden.chudan_kangi',
	gedan: 'kukishinden.buki.rokushakubo.shoden.gedan_kangi',
	ihen: 'kukishinden.buki.rokushakubo.shoden.ihen_kangi',
	ichi: 'togakure.taijutsu.kamae.ichi_no_kamae'
};
const SANSHIN = (kata: string) => `gyokko.taijutsu.sanshin.${kata}_no_kata`;
export const NEW_CLIP = '2026-12-28_new_clip.webm'; // backend.sh's, for the upload page (not uploaded)
export const KOKU_PAGE = 'schools/gyokko/taijutsu/jo_ryaku/koku';

type Tag = { id: string; value?: string };
interface Clip {
	file: string;
	copyright: string;
	url?: string;
	inProgress?: true; // segments, not all of them yet
	tags: Tag[];
	segments: [technique: string, begin: number, end: number, performer: string][];
}
const A = 'Aiko Tanaka';
const R = 'Ren Mori';
export const CLIPS: Clip[] = [
	{
		file: '2026-03-14_dojo_gyokko.webm',
		copyright: 'kanninkan',
		tags: [
			{ id: 'location', value: 'dojo' },
			{ id: 'event', value: 'class' },
			{ id: 'year', value: '2026' }
		],
		segments: [
			[TECH.koku, 2, 14, A],
			[TECH.keto, 16, 28, A],
			[TECH.danshu, 30, 42, R],
			[TECH.hanebi, 44, 58, R]
		]
	},
	{
		file: '2025-11-02_seminar_kukishinden.webm',
		copyright: 'standard',
		tags: [
			{ id: 'event', value: 'seminar' },
			{ id: 'year', value: '2025' }
		],
		segments: [
			[TECH.chudan, 1, 12, R],
			[TECH.gedan, 14, 26, R],
			[TECH.ihen, 28, 40, A]
		]
	},
	{
		file: '2024-06-21_sanshin_outdoor.webm',
		copyright: 'kanninkan',
		tags: [
			{ id: 'location', value: 'outdoor' },
			{ id: 'year', value: '2024' }
		],
		segments: [
			[SANSHIN('chi'), 2, 9, A],
			[SANSHIN('sui'), 10, 17, A],
			[SANSHIN('ka'), 18, 25, A],
			[SANSHIN('fu'), 26, 32, A],
			[SANSHIN('ku'), 33, 39, A]
		]
	},
	{
		file: '2023-09-09_taikai.webm',
		copyright: 'kanninkan',
		url: 'https://example.org/videos/taikai-2023',
		inProgress: true,
		tags: [
			{ id: 'event', value: 'demo' },
			{ id: 'year', value: '2023' },
			{ id: 'source', value: 'youtube' }
		],
		segments: [
			[TECH.koku, 3, 15, R],
			[TECH.ichi, 18, 28, R]
		]
	},
	{ file: '2022-04-30_keiko.webm', copyright: 'kanninkan', tags: [{ id: 'location', value: 'dojo' }], segments: [] }
];

// The sample book: positions in pt on an A5 page (420 × 595), the highlight's line and the region.
const PAGE = 'position: relative; width: 420pt; height: 595pt; page-break-after: always; overflow: hidden';
const P = (top: number, text: string, size = 11) =>
	`<p style="position: absolute; left: 40pt; right: 40pt; top: ${top}pt; margin: 0; font-size: ${size}pt; line-height: 1.4">${text}</p>`;
export const BOOK = {
	file: 'notes-on-gyokko-ryu.pdf',
	title: 'Notes on the Gyokko Ryu',
	highlight: [42, 157, 360] as const, // x from, y, x to: the first line of the first paragraph
	region: [60, 300, 360, 470] as const, // the diagram
	html: `<!doctype html><html><head><title>Notes on the Gyokko Ryu</title>
<style>@page { size: A5; margin: 0 } body { margin: 0; font-family: 'DejaVu Serif', serif; color: #222 }</style></head><body>
<div style="${PAGE}">
${P(60, 'Notes on the Gyokko Ryu', 20)}
${P(95, 'Sample book for the Video Ninja user guide', 10)}
${P(150, 'Koku, the empty space: the opponent strikes into a space that is no longer there. The body moves first, the hands follow.')}
${P(230, 'Footwork of the first form:', 11)}
<svg style="position: absolute; left: 60pt; top: 300pt" width="300pt" height="170pt" viewBox="0 0 300 170">
<rect x="1" y="1" width="298" height="168" fill="#f6f1e7" stroke="#8a6d3b"/>
<circle cx="60" cy="120" r="14" fill="#8a6d3b"/><circle cx="150" cy="70" r="14" fill="#8a6d3b"/>
<circle cx="240" cy="120" r="14" fill="#8a6d3b"/>
<path d="M74 112 L136 78 M164 78 L226 112" stroke="#333" stroke-width="3" fill="none" marker-end="url(#a)"/>
<defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10z"/></marker></defs>
<text x="40" y="155" font-size="12">1</text><text x="145" y="45" font-size="12">2</text><text x="235" y="155" font-size="12">3</text>
</svg>
${P(520, '1', 9)}
</div>
<div style="${PAGE}">
${P(60, 'Keto, the kicking fall', 14)}
${P(100, 'Keto keeps the distance with the leg: the kick to the ankle breaks the balance before any throw. Practise slowly, then at speed.')}
${P(180, 'Danshu and Hanebi follow the same principle: move off the line of attack, then answer.')}
${P(520, '2', 9)}
</div>
</body></html>`
};

export interface State {
	users: Record<string, Account>;
	performers?: Record<string, string>;
	videos: Record<string, number>; // file name → video ID
	book: number;
	annotations: number[]; // the highlight's, the region's
}
const STATE = `${DOCS}/state.json`;
export const saveState = (s: State) => writeFileSync(STATE, JSON.stringify(s, null, '\t'));
export const loadState = (): State => JSON.parse(readFileSync(STATE, 'utf8'));
