import { error, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { createOAuthState, isOAuthConfigured } from '$lib/server/auth';

export const prerender = false;

export const GET: RequestHandler = ({ url, cookies }) => {
	if (!isOAuthConfigured() || !env.GITHUB_CLIENT_ID) {
		error(503, 'GitHub OAuth 尚未配置');
	}

	const returnTo = url.searchParams.get('returnTo') ?? '/blog';
	const isSecure = url.protocol === 'https:';
	const state = createOAuthState(cookies, returnTo, isSecure);

	const callbackUrl = `${url.origin}/api/auth/callback`;
	const params = new URLSearchParams({
		client_id: env.GITHUB_CLIENT_ID,
		redirect_uri: callbackUrl,
		scope: 'public_repo',
		state
	});

	redirect(302, `https://github.com/login/oauth/authorize?${params.toString()}`);
};
