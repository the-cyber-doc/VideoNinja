import { api, get, type Fetch } from './client';
import type { Performer } from './types';

export const listPerformers = (fetch?: Fetch) => get<Performer[]>('/api/performers', fetch);
export const addPerformer = (name: string) => api<Performer>('/api/performers', { name });
