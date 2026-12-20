// The Accesses page's actions and their state (busy, the last error and the section it belongs to,
// the last link handed out):
// - users: create one, copy an invitation link again, change a role or the groups, reset,
//   deactivate or delete an account;
// - groups: add, remove;
// - the matrix of groups × entitlements: a draft of ticked boxes ($lib/accesses/matrix.ts), saved
//   whole or put back as saved.
// The lists themselves are the page's data (+page.ts), loaded again after a change.
import { invalidate } from '$app/navigation';
import { cellsOf, inGroups, sameCells, toBody, toggled } from '#lib/accesses/matrix.js';
import { createGroup, deleteGroup, saveMatrix, setUserGroups } from '#lib/api/accesses.js';
import type { Group, GroupEntitlements, Invite, UserRow } from '#lib/api/types.js';
import { createUser, deactivateUser, deleteUser, getInvite, resetUser, setRole } from '#lib/api/users.js';
import { url } from '#lib/base.js';

/** An invitation link handed out: shown so it can be copied by hand too. */
export interface InviteLink {
	username: string;
	url: string;
	expires_at: string;
	/** Copied to the clipboard already (else: no clipboard access). */
	copied: boolean;
}

/** Where the last error belongs: shown in that section. */
export type Place = 'users' | 'groups' | 'matrix';

export class AccessAdmin {
	busy = $state(false);
	error = $state<unknown>(null);
	place = $state<Place>('users');
	link = $state<InviteLink | null>(null);
	/** The matrix's boxes as saved, and as ticked now. */
	saved = $state<string[]>([]);
	draft = $state<string[]>([]);
	/** Just saved (the users' entitlements are being computed again): a note until the next change. */
	matrixSaved = $state(false);

	get dirty() {
		return !sameCells(this.draft, this.saved);
	}

	/** The server's matrix (loaded again): unsaved boxes are kept, but those of removed groups. */
	sync(rows: GroupEntitlements[]) {
		const dirty = this.dirty;
		this.saved = cellsOf(rows);
		this.draft = dirty
			? inGroups(
					this.draft,
					rows.map((r) => r.group)
				)
			: this.saved;
	}

	toggle(group: number, entitlement: string) {
		this.draft = toggled(this.draft, group, entitlement);
		this.matrixSaved = false;
	}

	/** Back to the saved matrix. */
	cancel() {
		this.draft = this.saved;
	}

	/** The whole matrix saved; the server computes everybody's entitlements again, in the background. */
	save = (groups: Group[]) =>
		this.#run('matrix', async () => {
			const draft = this.draft;
			await saveMatrix(
				toBody(
					draft,
					groups.map((g) => g.id)
				)
			);
			this.saved = draft;
			this.matrixSaved = true;
			await invalidate('app:users');
		});

	addGroup = (name: string) =>
		this.#run('groups', async () => {
			await createGroup({ name });
			await invalidate('app:users');
		});

	/** The group, its memberships and its boxes in the matrix. Confirm first. */
	removeGroup = (group: Group) =>
		this.#run('groups', async () => {
			await deleteGroup(group.id);
			await invalidate('app:users');
		});

	/** The user's groups (false: refused, the error shown; the page shows the previous ones again). */
	changeGroups = (user: UserRow, groups: number[]) =>
		this.#run('users', async () => {
			await setUserGroups(user.id, { groups });
			await invalidate('app:users');
		});

	/** A new user without credentials; true when created (its link is shown). */
	create = (username: string, role: string) =>
		this.#run('users', async () => {
			await this.#show(username, await createUser({ username, role }));
			await invalidate('app:users');
		});

	copyInvite = (user: UserRow) => this.#run('users', async () => this.#show(user.username, await getInvite(user.id)));

	/** Another role for the user (false: refused, the error shown; the page shows the old one again). */
	changeRole = (user: UserRow, role: string) =>
		this.#run('users', async () => {
			await setRole(user.id, { role });
			await invalidate('app:users');
		});

	/** The password, authenticator and sessions removed; a new invitation. Confirm first. */
	reset = (user: UserRow) =>
		this.#run('users', async () => {
			await this.#show(user.username, await resetUser(user.id));
			await invalidate('app:users');
		});

	/** Credentials, sessions and invitation removed (reactivated by a reset). Confirm first. */
	deactivate = (user: UserRow) =>
		this.#run('users', async () => {
			await deactivateUser(user.id);
			await invalidate('app:users');
		});

	/** The user deleted, their content kept under "a deleted user". Confirm first. */
	remove = (user: UserRow) =>
		this.#run('users', async () => {
			await deleteUser(user.id);
			if (this.link?.username === user.username) this.link = null;
			await invalidate('app:users');
		});

	async #run(place: Place, action: () => Promise<void>): Promise<boolean> {
		this.busy = true;
		this.error = null;
		this.place = place;
		try {
			await action();
			return true;
		} catch (e) {
			this.error = e;
			return false;
		} finally {
			this.busy = false;
		}
	}

	/** Show the invitation link and try to copy it to the clipboard. */
	async #show(username: string, invite: Invite) {
		const href = `${location.origin}${url('/register')}#${invite.token}`;
		let copied = false;
		try {
			await navigator.clipboard.writeText(href);
			copied = true;
		} catch {
			// No clipboard access: the link stays visible to copy by hand.
		}
		this.link = { username, url: href, expires_at: invite.expires_at, copied };
	}
}
