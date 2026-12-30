// The pages' data loads: who is logged in (or the setup, the login first), the
// accesses checked before anything shows, and failures returned for the page to show.
import { isRedirect } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { session } from '#lib/session.svelte.js';

const api = vi.hoisted(() => ({
	isInitialized: vi.fn(),
	currentUser: vi.fn(),
	listUsers: vi.fn(),
	listRoles: vi.fn(),
	listGroups: vi.fn(),
	listEntitlements: vi.fn(),
	getMatrix: vi.fn(),
	listPerformers: vi.fn(),
	listTags: vi.fn(),
	listCopyrights: vi.fn(),
	listTagDefinitions: vi.fn(),
	listProposals: vi.fn(),
	uploadLimits: vi.fn(),
	uploadsAvailable: vi.fn(),
	listBooks: vi.fn(),
	getBook: vi.fn(),
	listAnnotations: vi.fn()
}));
vi.mock('#lib/api/setup.js', () => ({ isInitialized: api.isInitialized }));
vi.mock('#lib/api/auth.js', () => ({ currentUser: api.currentUser }));
vi.mock('#lib/api/users.js', () => ({ listUsers: api.listUsers, listRoles: api.listRoles }));
vi.mock('#lib/api/accesses.js', () => ({
	listGroups: api.listGroups,
	listEntitlements: api.listEntitlements,
	getMatrix: api.getMatrix
}));
vi.mock('#lib/api/performers.js', () => ({ listPerformers: api.listPerformers }));
vi.mock('#lib/api/tags.js', () => ({ listTags: api.listTags, listTagDefinitions: api.listTagDefinitions }));
vi.mock('#lib/api/copyrights.js', () => ({ listCopyrights: api.listCopyrights }));
vi.mock('#lib/api/proposals.js', () => ({ listProposals: api.listProposals }));
vi.mock('#lib/api/uploads.js', () => ({ uploadLimits: api.uploadLimits, uploadsAvailable: api.uploadsAvailable }));
vi.mock('#lib/api/books.js', () => ({
	listBooks: api.listBooks,
	getBook: api.getBook,
	listAnnotations: api.listAnnotations
}));

const { load: layout } = await import('./+layout');
const { load: usersPage } = await import('./accesses/+page');
const { load: oldUsersPage } = await import('./admin/users/+page');
const { load: uploadPage } = await import('./upload/+page');
const { load: codecsPage } = await import('./upload/codecs/+page');
const { load: booksPage } = await import('./books/+page');
const { load: bookPage } = await import('./books/[id]/+page');
const { load: optionsPage } = await import('./options/+page');
const root = await import('../+layout');

const user = (...access: string[]) => ({ id: 1, username: 'admin', access });
/** SvelteKit's fetch, given to every load: each API call of a load must get it (SvelteKit
 * tracks what a load reads; any other fetch is warned about in development). */
const kitFetch = vi.fn() as unknown as typeof fetch;
/** What SvelteKit passes a page's load: the layout's data, the dependencies it records, its fetch. */
const event = (data: unknown) => {
	const depends = vi.fn();
	return {
		parent: async () => data,
		depends,
		event: { parent: async () => data, depends, fetch: kitFetch } as never
	};
};
/** Every call of every API function called so far had SvelteKit's fetch as its last argument. */
const expectKitFetch = () => {
	const called = Object.entries(api).filter(([, f]) => f.mock.calls.length > 0);
	expect(called.length).toBeGreaterThan(0);
	for (const [name, f] of called) for (const args of f.mock.calls) expect(args.at(-1), name).toBe(kitFetch);
};
const redirectOf = async (promise: Promise<unknown>) => {
	const e = await promise.catch((e) => e);
	return isRedirect(e) ? e.location : e;
};

afterEach(() => {
	vi.resetAllMocks();
	session.user = null;
});

describe('(app) layout', () => {
	it('the user, shared with the pages', async () => {
		api.isInitialized.mockResolvedValue(true);
		api.currentUser.mockResolvedValue(user());
		expect(await layout({ fetch: kitFetch } as never)).toEqual({ user: user(), error: null });
		expectKitFetch();
		expect(session.user).toEqual(user());
	});

	it('not set up: the setup; not logged in: the login', async () => {
		api.isInitialized.mockResolvedValue(false);
		expect(await redirectOf(layout({} as never) as Promise<unknown>)).toBe('/setup');
		api.isInitialized.mockResolvedValue(true);
		api.currentUser.mockResolvedValue(null);
		expect(await redirectOf(layout({} as never) as Promise<unknown>)).toBe('/login');
	});

	it('the server unreachable: returned, shown by the layout', async () => {
		const offline = new ApiError(0, 'network');
		api.isInitialized.mockRejectedValue(offline);
		expect(await layout({} as never)).toEqual({ user: null, error: offline });
	});
});

describe('accesses', () => {
	it('its access first; reloaded on a language change or a change of a list', async () => {
		api.listUsers.mockResolvedValue([{ id: 1 }]);
		api.listRoles.mockResolvedValue([{ id: 'admin' }]);
		api.listGroups.mockResolvedValue([{ id: 2 }]);
		api.listEntitlements.mockResolvedValue([{ id: 'none' }]);
		api.getMatrix.mockResolvedValue([{ group: 2, entitlements: ['none'] }]);
		const { event: e, depends } = event({ user: user('user_mgmt') });
		expect(await usersPage(e)).toEqual({
			users: [{ id: 1 }],
			roles: [{ id: 'admin' }],
			groups: [{ id: 2 }],
			entitlements: [{ id: 'none' }],
			matrix: [{ group: 2, entitlements: ['none'] }],
			error: null
		});
		expectKitFetch();
		expect(depends).toHaveBeenCalledWith('app:lang', 'app:users');
		expect(await redirectOf(usersPage(event({ user: user() }).event) as Promise<unknown>)).toBe('/');
		expect(await redirectOf(usersPage(event({ user: null }).event) as Promise<unknown>)).toBe('/');
	});

	it('a failed load: empty lists and the error', async () => {
		const failed = new ApiError(500, 'internal');
		api.listUsers.mockRejectedValue(failed);
		api.listRoles.mockResolvedValue([]);
		expect(await usersPage(event({ user: user('user_mgmt') }).event)).toEqual({
			users: [],
			roles: [],
			groups: [],
			entitlements: [],
			matrix: [],
			error: failed
		});
	});

	it('the old address of User Management leads there', async () => {
		expect(await redirectOf((async () => oldUsersPage(event({}).event))() as Promise<unknown>)).toBe('/accesses');
	});
});

describe('options page', () => {
	it('the options access first, then every tag definition and proposed entry', async () => {
		api.listTagDefinitions.mockResolvedValue([{ id: 'year' }]);
		api.listProposals.mockResolvedValue([{ id: 'kote' }]);
		expect(await optionsPage(event({ user: user('options') }).event)).toEqual({
			tags: [{ id: 'year' }],
			proposals: [{ id: 'kote' }],
			error: null
		});
		expectKitFetch();
		expect(await redirectOf(optionsPage(event({ user: user('user_mgmt') }).event) as Promise<unknown>)).toBe('/');
		expect(await redirectOf(optionsPage(event({ user: null }).event) as Promise<unknown>)).toBe('/');
	});

	it('a failed load: no tags, no proposed entries, and the error', async () => {
		const failed = new ApiError(500, 'internal');
		api.listTagDefinitions.mockRejectedValue(failed);
		api.listProposals.mockResolvedValue([]);
		expect(await optionsPage(event({ user: user('options') }).event)).toEqual({
			tags: [],
			proposals: [],
			error: failed
		});
	});
});

describe('upload page', () => {
	it('its access first; what the annotation needs and what the server takes', async () => {
		api.listPerformers.mockResolvedValue([{ id: 'p' }]);
		api.listTags.mockResolvedValue([{ id: 't' }]);
		api.listCopyrights.mockResolvedValue([{ id: 'none' }]);
		api.uploadLimits.mockResolvedValue({ max_bytes: 1, extensions: ['mp4'], book_max_bytes: 1 });
		api.uploadsAvailable.mockResolvedValue(false);
		expect(await uploadPage(event({ user: user('upload') }).event)).toEqual({
			performers: [{ id: 'p' }],
			tags: [{ id: 't' }],
			copyrights: [{ id: 'none' }],
			limits: { max_bytes: 1, extensions: ['mp4'], book_max_bytes: 1 },
			available: false,
			error: null
		});
		expectKitFetch();
		expect(await redirectOf(uploadPage(event({ user: user() }).event) as Promise<unknown>)).toBe('/');
	});

	it('what failed is replaced by a default; the lists’ error shown', async () => {
		const failed = new ApiError(0, 'network');
		for (const fn of [api.listPerformers, api.uploadLimits, api.uploadsAvailable]) fn.mockRejectedValue(failed);
		api.listTags.mockResolvedValue([]);
		api.listCopyrights.mockResolvedValue([]);
		expect(await uploadPage(event({ user: user('upload') }).event)).toEqual({
			performers: [],
			tags: [],
			copyrights: [],
			limits: null,
			available: true,
			error: failed
		});
	});
});

describe('test local codecs page', () => {
	it('the upload access, else home', async () => {
		expect(await codecsPage(event({ user: user('upload') }).event)).toBeUndefined();
		expect(await redirectOf(codecsPage(event({ user: user('comment') }).event) as Promise<unknown>)).toBe('/');
		expect(await redirectOf(codecsPage(event({ user: null }).event) as Promise<unknown>)).toBe('/');
	});
});

describe('books page', () => {
	it('needs the book_mgmt access; the books and tags, or the failure', async () => {
		api.listBooks.mockResolvedValue([{ id: 1 }]);
		api.listTags.mockResolvedValue([{ id: 'year' }]);
		api.listCopyrights.mockResolvedValue([{ id: 'none' }]);
		const { event: e, depends } = event({ user: user('book_mgmt') });
		expect(await booksPage(e)).toEqual({
			books: [{ id: 1 }],
			tags: [{ id: 'year' }],
			copyrights: [{ id: 'none' }],
			error: null
		});
		expectKitFetch();
		expect(depends).toHaveBeenCalledWith('app:books', 'app:lang');
		const failure = new ApiError(500, 'internal');
		api.listBooks.mockRejectedValue(failure);
		api.listTags.mockRejectedValue(failure);
		api.listCopyrights.mockRejectedValue(failure);
		expect(await booksPage(event({ user: user('book_mgmt') }).event)).toEqual({
			books: [],
			tags: [],
			copyrights: [],
			error: failure
		});
		expect(await redirectOf(booksPage(event({ user: user('video_mgmt') }).event) as Promise<unknown>)).toBe('/');
		expect(await redirectOf(booksPage(event({ user: null }).event) as Promise<unknown>)).toBe('/');
	});
});

describe('one book', () => {
	const load = (id: string, u = user('book_mgmt')) => {
		const { event: e, depends } = event({ user: u });
		return { promise: Promise.resolve(bookPage({ ...(e as object), params: { id } } as never)), depends };
	};

	it('needs book_mgmt; a published book with its annotations and the tags', async () => {
		api.getBook.mockResolvedValue({ id: 7, status: 'published' });
		api.listAnnotations.mockResolvedValue([{ id: 1 }]);
		api.listTags.mockResolvedValue([{ id: 'year' }]);
		api.listCopyrights.mockResolvedValue([{ id: 'none' }]);
		const { promise, depends } = load('7');
		expect(await promise).toEqual({
			book: { id: 7, status: 'published' },
			annotations: [{ id: 1 }],
			tags: [{ id: 'year' }],
			copyrights: [{ id: 'none' }],
			error: null
		});
		expect(depends).toHaveBeenCalledWith('app:lang');
		expect(api.listAnnotations).toHaveBeenCalledWith(7, kitFetch);
		expectKitFetch();
		expect(await redirectOf(load('7', user('video_mgmt')).promise)).toBe('/');
	});

	it('not published: no annotations asked; an unknown book or a bad ID', async () => {
		api.getBook.mockResolvedValue({ id: 7, status: 'queued' });
		api.listTags.mockResolvedValue([]);
		api.listCopyrights.mockResolvedValue([]);
		expect((await load('7').promise)?.annotations).toEqual([]);
		expect(api.listAnnotations).not.toHaveBeenCalled();
		const failure = new ApiError(404, 'book.unknown');
		api.getBook.mockRejectedValue(failure);
		expect(await load('7').promise).toEqual({
			book: null,
			annotations: [],
			tags: [],
			copyrights: [],
			error: failure
		});
		for (const id of ['x', '0', '1.5'])
			expect((await load(id).promise.catch((e: { status: number }) => e))!.status).toBe(404);
	});
});

describe('root layout', () => {
	it('a single-page app: no server rendering', () => expect(root.ssr).toBe(false));
});
