// One book: the 'book_mgmt' access, checked before anything shows; then the book, its
// annotations, the tags and the copyrights (named in the user's language: the edit form's).
import { error, redirect } from '@sveltejs/kit';
import { getBook, listAnnotations } from '#lib/api/books.js';
import { listCopyrights } from '#lib/api/copyrights.js';
import { listTags } from '#lib/api/tags.js';
import { url } from '#lib/base.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent, params, depends, fetch }) => {
	depends('app:lang');
	const { user } = await parent();
	if (!user?.access.includes('book_mgmt')) redirect(307, url('/'));
	const id = Number(params.id);
	if (!Number.isInteger(id) || id < 1) error(404);
	try {
		const book = await getBook(id, fetch);
		const [annotations, tags, copyrights] = await Promise.all([
			book.status === 'published' ? listAnnotations(id, fetch) : Promise.resolve([]),
			listTags(fetch),
			listCopyrights(fetch)
		]);
		return { book, annotations, tags, copyrights, error: null as unknown };
	} catch (e) {
		return { book: null, annotations: [], tags: [], copyrights: [], error: e };
	}
};
