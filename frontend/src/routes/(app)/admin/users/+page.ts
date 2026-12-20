// User Management became Accesses: old links and bookmarks lead there.
import { redirect } from '@sveltejs/kit';
import { url } from '#lib/base.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => redirect(308, url('/accesses'));
