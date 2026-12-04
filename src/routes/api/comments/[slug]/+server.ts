import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPost } from '$lib/blog';
import type { CommentsResponse } from '$lib/annotations/types';
import { readSession } from '$lib/server/auth';
import {
	addDiscussionComment,
	ALLOWED_REACTIONS,
	ensureCommentDiscussion,
	findCommentDiscussion,
	formatCommentDiscussionTitle
} from '$lib/server/discussions';

export const prerender = false;

export const GET: RequestHandler = async ({ params, cookies }) => {
	const post = await getPost(params.slug);
	if (!post) error(404, '文章不存在');

	const session = readSession(cookies);
	try {
		const { configured, discussion } = await findCommentDiscussion(params.slug, session?.token);
		const payload: CommentsResponse = {
			slug: params.slug,
			discussionId: discussion?.id ?? null,
			discussionTitle: formatCommentDiscussionTitle(params.slug),
			discussionUrl: discussion?.url ?? null,
			reactions:
				discussion?.reactions ??
				ALLOWED_REACTIONS.map((content) => ({ content, count: 0, viewerHasReacted: false })),
			comments: discussion?.comments ?? [],
			configured
		};
		return json(payload, {
			headers: {
				'Cache-Control': session
					? 'private, no-cache'
					: 'public, s-maxage=60, stale-while-revalidate=300'
			}
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : '加载评论失败';
		error(502, message);
	}
};

export const POST: RequestHandler = async ({ params, request, cookies }) => {
	const post = await getPost(params.slug);
	if (!post) error(404, '文章不存在');

	const session = readSession(cookies);
	if (!session) {
		error(401, '请先使用 GitHub 登录后再发表评论');
	}

	let payload: { body?: string; replyToId?: string };
	try {
		payload = await request.json();
	} catch {
		error(400, '请求格式无效');
	}

	const body = (payload.body ?? '').trim();
	if (!body || body.length > 8000) {
		error(400, '评论内容不能为空，且不能超过 8000 字');
	}

	try {
		const discussion = await ensureCommentDiscussion({
			slug: params.slug,
			summary: post.meta.summary ?? '',
			userToken: session.token
		});

		const created = await addDiscussionComment({
			discussionId: discussion.id,
			body,
			replyToId: payload.replyToId,
			userToken: session.token
		});

		if (payload.replyToId) {
			return json(
				{
					discussionId: discussion.id,
					discussionUrl: discussion.url,
					reply: created
				},
				{ status: 201 }
			);
		}

		return json(
			{
				discussionId: discussion.id,
				discussionUrl: discussion.url,
				comment: {
					...created,
					bodyHTML: created.bodyHTML ?? '',
					reactions:
						created.reactions ??
						ALLOWED_REACTIONS.map((content) => ({ content, count: 0, viewerHasReacted: false })),
					replies: []
				}
			},
			{ status: 201 }
		);
	} catch (err) {
		const message = err instanceof Error ? err.message : '发送评论失败';
		error(502, message);
	}
};
