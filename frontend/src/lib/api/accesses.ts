// Accesses: groups, their members and the entitlements they give (the "user_mgmt" access; the
// server checks it on every call). The users themselves: users.ts.
import { api, get, type Fetch } from './client';
import type { Entitlement, Group, GroupEntitlements, NewGroup, UserGroups } from './types';

/** Every group by name, with its number of members. */
export const listGroups = (fetch?: Fetch) => get<Group[]>('/api/admin/groups', fetch);
export const createGroup = (body: NewGroup) => api<Group>('/api/admin/groups', body);
/** The group, its memberships and its entitlements; its members' entitlements computed again. */
export const deleteGroup = (id: number) => api<void>(`/api/admin/groups/${id}`, undefined, 'DELETE');
/** Every group the user is a member of (the others are left); their entitlements computed again. */
export const setUserGroups = (id: number, body: UserGroups) => api<void>(`/api/admin/users/${id}/groups`, body, 'PUT');
/** Every entitlement in its order, named in the request's language. */
export const listEntitlements = (fetch?: Fetch) => get<Entitlement[]>('/api/admin/entitlements', fetch);
/** Which entitlements each group gives: every group. */
export const getMatrix = (fetch?: Fetch) => get<GroupEntitlements[]>('/api/admin/group-entitlements', fetch);
/** The whole matrix replaced; everybody's entitlements computed again in the background. */
export const saveMatrix = (body: GroupEntitlements[]) => api<void>('/api/admin/group-entitlements', body, 'PUT');
