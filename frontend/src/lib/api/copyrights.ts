import { get, type Fetch } from './client';
import type { Copyright } from './types';

/** Every copyright a video or a book may fall under, in order, named and explained in the request's language. */
export const listCopyrights = (fetch?: Fetch) => get<Copyright[]>('/api/copyrights', fetch);
