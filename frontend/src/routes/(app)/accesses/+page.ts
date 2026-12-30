// Accesses (users, groups, entitlements): the 'user_mgmt' access, checked before anything shows
// (the menu hides the entry too; the API refuses every call without it, whatever the page does).
import { redirect } from '@sveltejs/kit';
import { getMatrix, listEntitlements, listGroups } from '#lib/api/accesses.js';
import { listRoles, listUsers } from '#lib/api/users.js';
import { url } from '#lib/base.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, depends, fetch }) => {
	// Loaded again on a language change (the server translates the role and entitlement names)
	// and after a change of a list (invalidate('app:users')).
	depends('app:lang', 'app:users');
	const { user } = await parent();
	if (!user?.access.includes('user_mgmt')) redirect(307, url('/'));
	try {
		const [users, roles, groups, entitlements, matrix] = await Promise.all([
			listUsers(fetch),
			listRoles(fetch),
			listGroups(fetch),
			listEntitlements(fetch),
			getMatrix(fetch)
		]);
		return { users, roles, groups, entitlements, matrix, error: null as unknown };
	} catch (e) {
		return { users: [], roles: [], groups: [], entitlements: [], matrix: [], error: e };
	}
};
