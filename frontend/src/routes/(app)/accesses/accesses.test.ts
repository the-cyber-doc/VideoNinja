import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { AccessAdmin } from './accesses.svelte';

const mocks = vi.hoisted(() => ({
	invalidate: vi.fn(async () => {}),
	createUser: vi.fn(),
	getInvite: vi.fn(),
	resetUser: vi.fn(),
	deactivateUser: vi.fn(),
	deleteUser: vi.fn(),
	setRole: vi.fn(),
	createGroup: vi.fn(),
	deleteGroup: vi.fn(),
	setUserGroups: vi.fn(),
	saveMatrix: vi.fn()
}));
vi.mock('$app/navigation', () => ({ invalidate: mocks.invalidate }));
vi.mock('#lib/api/accesses.js', () => ({
	createGroup: mocks.createGroup,
	deleteGroup: mocks.deleteGroup,
	setUserGroups: mocks.setUserGroups,
	saveMatrix: mocks.saveMatrix
}));
vi.mock('#lib/api/users.js', () => ({
	createUser: mocks.createUser,
	getInvite: mocks.getInvite,
	resetUser: mocks.resetUser,
	deactivateUser: mocks.deactivateUser,
	deleteUser: mocks.deleteUser,
	setRole: mocks.setRole
}));

const invite = { token: 'tok', expires_at: '2026-11-05T10:00:00+01:00' };
const kenji = { id: 2, username: 'kenji' } as never;
let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
	writeText = vi.fn(async () => {});
	vi.stubGlobal('location', new URL('https://app.test/accesses'));
	vi.stubGlobal('navigator', { clipboard: { writeText } });
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

describe('user management actions', () => {
	it('create: the invitation link shown and copied, the list reloaded', async () => {
		mocks.createUser.mockResolvedValue(invite);
		const admin = new AccessAdmin();
		expect(await admin.create('kenji', 'user')).toBe(true);
		expect(mocks.createUser).toHaveBeenCalledWith({ username: 'kenji', role: 'user' });
		expect(admin.link).toEqual({
			username: 'kenji',
			url: 'https://app.test/register#tok',
			expires_at: invite.expires_at,
			copied: true
		});
		expect(writeText).toHaveBeenCalledWith('https://app.test/register#tok');
		expect(mocks.invalidate).toHaveBeenCalledWith('app:users');
		expect(admin.busy).toBe(false);
	});

	it('the link again, without the clipboard: shown to copy by hand', async () => {
		mocks.getInvite.mockResolvedValue(invite);
		writeText.mockRejectedValue(new Error('denied'));
		const admin = new AccessAdmin();
		expect(await admin.copyInvite(kenji)).toBe(true);
		expect(admin.link?.copied).toBe(false);
		expect(mocks.invalidate).not.toHaveBeenCalled();
	});

	it('reset: a new link, the list reloaded; a failure kept for the page', async () => {
		mocks.resetUser.mockResolvedValue(invite);
		const admin = new AccessAdmin();
		expect(await admin.reset(kenji)).toBe(true);
		expect(mocks.resetUser).toHaveBeenCalledWith(2);
		expect(mocks.invalidate).toHaveBeenCalledWith('app:users');
		const refused = new ApiError(403, 'auth.access_denied');
		mocks.resetUser.mockRejectedValue(refused);
		expect(await admin.reset(kenji)).toBe(false);
		expect([admin.error, admin.busy]).toEqual([refused, false]);
	});

	it('another role: sent, the list reloaded; refused: false, the error kept, the list as it was', async () => {
		mocks.setRole.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		expect(await admin.changeRole(kenji, 'uploader')).toBe(true);
		expect(mocks.setRole).toHaveBeenCalledWith(2, { role: 'uploader' });
		expect(mocks.invalidate).toHaveBeenCalledWith('app:users');
		mocks.invalidate.mockClear();
		const refused = new ApiError(422, 'user.unknown_role');
		mocks.setRole.mockRejectedValue(refused);
		expect(await admin.changeRole(kenji, 'shogun')).toBe(false);
		expect([admin.error, admin.busy]).toEqual([refused, false]);
		expect(mocks.invalidate).not.toHaveBeenCalled();
	});

	it('deactivate: the list reloaded', async () => {
		mocks.deactivateUser.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		expect(await admin.deactivate(kenji)).toBe(true);
		expect(mocks.deactivateUser).toHaveBeenCalledWith(2);
		expect(mocks.invalidate).toHaveBeenCalledWith('app:users');
	});

	it("delete: the list reloaded, the deleted user's link no longer shown", async () => {
		mocks.createUser.mockResolvedValue(invite);
		mocks.deleteUser.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		await admin.create('hana', 'user');
		expect(await admin.remove(kenji)).toBe(true);
		expect(admin.link?.username).toBe('hana'); // someone else's: kept
		await admin.create('kenji', 'user');
		expect(await admin.remove(kenji)).toBe(true);
		expect(mocks.deleteUser).toHaveBeenCalledWith(2);
		expect(admin.link).toBeNull();
	});
});

describe('groups', () => {
	const senpai = { id: 1, name: 'senpai', members: 2 };

	it('added, removed: the lists reloaded; a failure kept for the groups section', async () => {
		mocks.createGroup.mockResolvedValue(senpai);
		mocks.deleteGroup.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		expect(await admin.addGroup('senpai')).toBe(true);
		expect(mocks.createGroup).toHaveBeenCalledWith({ name: 'senpai' });
		expect(await admin.removeGroup(senpai)).toBe(true);
		expect(mocks.deleteGroup).toHaveBeenCalledWith(1);
		expect(mocks.invalidate).toHaveBeenCalledTimes(2);
		const taken = new ApiError(409, 'group.exists');
		mocks.createGroup.mockRejectedValue(taken);
		expect(await admin.addGroup('senpai')).toBe(false);
		expect([admin.error, admin.place]).toEqual([taken, 'groups']);
	});

	it("a user's groups: sent whole; refused: false, the error in the users section", async () => {
		mocks.setUserGroups.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		expect(await admin.changeGroups(kenji, [1, 3])).toBe(true);
		expect(mocks.setUserGroups).toHaveBeenCalledWith(2, { groups: [1, 3] });
		expect(mocks.invalidate).toHaveBeenCalledWith('app:users');
		const gone = new ApiError(404, 'group.unknown');
		mocks.setUserGroups.mockRejectedValue(gone);
		expect(await admin.changeGroups(kenji, [9])).toBe(false);
		expect([admin.error, admin.place]).toEqual([gone, 'users']);
	});
});

describe('the matrix of groups and entitlements', () => {
	const rows = [
		{ group: 1, entitlements: ['kanninkan', 'none'] },
		{ group: 2, entitlements: [] }
	];
	const groups = [
		{ id: 1, name: 'senpai', members: 0 },
		{ id: 2, name: 'kohai', members: 0 }
	];

	it('ticked, put back as saved', () => {
		const admin = new AccessAdmin();
		admin.sync(rows);
		expect([admin.saved, admin.dirty]).toEqual([['1:kanninkan', '1:none'], false]);
		admin.toggle(2, 'none');
		expect([admin.draft, admin.dirty]).toEqual([['1:kanninkan', '1:none', '2:none'], true]);
		admin.cancel();
		expect([admin.draft, admin.dirty]).toEqual([['1:kanninkan', '1:none'], false]);
	});

	it('loaded again: unsaved boxes kept, but those of a removed group', () => {
		const admin = new AccessAdmin();
		admin.sync(rows);
		admin.toggle(2, 'none');
		admin.toggle(1, 'standard');
		admin.sync([rows[0]]); // group 2 removed meanwhile
		expect(admin.draft).toEqual(['1:kanninkan', '1:none', '1:standard']);
		admin.cancel();
		admin.sync([{ group: 1, entitlements: ['none'] }]); // nothing unsaved: as the server has it
		expect(admin.draft).toEqual(['1:none']);
	});

	it('saved whole: a note until the next change; refused: the error in the matrix section', async () => {
		mocks.saveMatrix.mockResolvedValue(undefined);
		const admin = new AccessAdmin();
		admin.sync(rows);
		admin.toggle(2, 'standard');
		expect(await admin.save(groups)).toBe(true);
		expect(mocks.saveMatrix).toHaveBeenCalledWith([
			{ group: 1, entitlements: ['kanninkan', 'none'] },
			{ group: 2, entitlements: ['standard'] }
		]);
		expect([admin.dirty, admin.matrixSaved]).toEqual([false, true]);
		admin.toggle(1, 'none');
		expect(admin.matrixSaved).toBe(false);
		const refused = new ApiError(422, 'entitlement.unknown', { entitlement: 'gold' });
		mocks.saveMatrix.mockRejectedValue(refused);
		expect(await admin.save(groups)).toBe(false);
		expect([admin.error, admin.place, admin.dirty]).toEqual([refused, 'matrix', true]);
	});
});
