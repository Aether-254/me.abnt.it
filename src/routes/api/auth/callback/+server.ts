import { error, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { consumeOAuthState, isOAuthConfigured, writeSession } from '$lib/server/auth';

export const prerender = false;

export const GET: RequestHandler = async ({ url, cookies, fetch }) => {
	if (!isOAuthConfigured() || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
		error(503, 'GitHub OAuth 尚未配置');
	}

	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const check = consumeOAuthState(cookies, state);
	if (!check.ok || !code) {
		error(400, '登录状态校验失败，请重新尝试登录。');
	}

	const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
		method: 'POST',
		headers: {
			Accept: 'application/json',
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({
			client_id: env.GITHUB_CLIENT_ID,
			client_secret: env.GITHUB_CLIENT_SECRET,
			code,
			redirect_uri: `${url.origin}/api/auth/callback`
		})
	});

	if (!tokenRes.ok) {
		error(502, '无法从 GitHub 获取访问令牌');
	}

	const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
	if (!tokenJson.access_token) {
		error(401, tokenJson.error_description ?? 'GitHub 授权失败');
	}

	const userRes = await fetch('https://api.github.com/user', {
		headers: {
			Authorization: `Bearer ${tokenJson.access_token}`,
			Accept: 'application/vnd.github+json',
			'User-Agent': 'me.abnt.it-annotations'
		}
	});

	if (!userRes.ok) {
		error(502, '无法获取 GitHub 用户信息');
	}

	const ghUser = (await userRes.json()) as {
		login: string;
		avatar_url: string;
		html_url: string;
	};

	writeSession(
		cookies,
		{
			token: tokenJson.access_token,
			user: {
				login: ghUser.login,
				avatarUrl: ghUser.avatar_url,
				url: ghUser.html_url
			}
		},
		url.protocol === 'https:'
	);

	redirect(302, check.returnTo);
};
