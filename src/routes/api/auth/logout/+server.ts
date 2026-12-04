import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearSession } from '$lib/server/auth';

export const prerender = false;

export const POST: RequestHandler = ({ cookies }) => {
	clearSession(cookies);
	return json({ ok: true });
};
