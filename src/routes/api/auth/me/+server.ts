import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isOAuthConfigured, readSession } from '$lib/server/auth';

export const prerender = false;

export const GET: RequestHandler = ({ cookies }) => {
	const session = readSession(cookies);
	return json(
		{
			oauthEnabled: isOAuthConfigured(),
			user: session?.user ?? null
		},
		{
			headers: { 'Cache-Control': 'no-store' }
		}
	);
};
