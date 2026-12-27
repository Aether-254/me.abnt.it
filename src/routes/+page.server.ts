import { getPosts } from '$lib/blog';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ posts: getPosts().slice(0, 3) });
