// Logging in and out, and who is logged in.
import { api, ApiError, get, type Fetch } from './client';
import type { Credentials, User } from './types';

export const login = (credentials: Credentials) => api<User>('/api/auth/login', credentials);
export const logout = () => api<void>('/api/auth/logout', {});

/** The logged-in user, or null. */
export async function currentUser(fetch?: Fetch): Promise<User | null> {
	try {
		return await get<User>('/api/auth/me', fetch);
	} catch (e) {
		if (e instanceof ApiError && e.status === 401) return null;
		throw e;
	}
}
