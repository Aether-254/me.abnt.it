import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { ReactionContent } from '$lib/annotations/types';
import { readSession } from '$lib/server/auth';
import { ALLOWED_REACTIONS, toggleDiscussionReaction } from '$lib/server/discussions';

export const prerender = false;

export const POST: RequestHandler = async ({ request, cookies }) => {
	const session = readSession(cookies);
	if (!session) {
		error(401, '请先使用 GitHub 登录后再回应');
	}

	let payload: { subjectId?: string; content?: string; active?: boolean };
	try {
		payload = await request.json();
	} catch {
		error(400, '请求格式无效');
	}

	const subjectId = (payload.subjectId ?? '').trim();
	const content = payload.content as ReactionContent;
	const active = Boolean(payload.active);

	if (!subjectId || !ALLOWED_REACTIONS.includes(content)) {
		error(400, '无效的回应参数');
	}

	try {
		await toggleDiscussionReaction({
			subjectId,
			content,
			active,
			userToken: session.token
		});
		return json({ ok: true });
	} catch (err) {
		const message = err instanceof Error ? err.message : '更新回应失败';
		error(502, message);
	}
};
