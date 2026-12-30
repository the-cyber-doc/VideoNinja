// Books: the 'book_mgmt' access, checked before anything shows (the menu hides the entry
// too; the API refuses every call without it, whatever the page does); then every book,
// the tags and the copyrights (the filter names them).
import { redirect } from '@sveltejs/kit';
import { listBooks } from '#lib/api/books.js';
import { listCopyrights } from '#lib/api/copyrights.js';
import { listTags } from '#lib/api/tags.js';
import { url } from '#lib/base.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, depends, fetch }) => {
	depends('app:books', 'app:lang'); // after a delete; tag and copyright names translated (the filter's)
	const { user } = await parent();
	if (!user?.access.includes('book_mgmt')) redirect(307, url('/'));
	const [books, tags, copyrights] = await Promise.allSettled([
		listBooks(fetch),
		listTags(fetch),
		listCopyrights(fetch)
	]);
	const failed = [books, tags, copyrights].find((r) => r.status === 'rejected');
	return {
		books: books.status === 'fulfilled' ? books.value : [],
		tags: tags.status === 'fulfilled' ? tags.value : [],
		copyrights: copyrights.status === 'fulfilled' ? copyrights.value : [],
		error: failed ? (failed as PromiseRejectedResult).reason : (null as unknown)
	};
};
