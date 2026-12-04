import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPost } from '$lib/blog';
import { site } from '$lib/site';
import {
	buildTextFragmentUrl,
	formatAnnotationComment,
	formatDiscussionTitle,
	parseAnnotationComment
} from '$lib/annotations/format';
import type { AnnotationsResponse } from '$lib/annotations/types';
import { readSession } from '$lib/server/auth';
import {
	addAnnotationComment,
	ensureAnnotationDiscussion,
	findAnnotationDiscussion
} from '$lib/server/discussions';

export const prerender = false;

export const GET: RequestHandler = async ({ params, cookies }) => {
	const post = await getPost(params.slug);
	if (!post) error(404, '文章不存在');

	const session = readSession(cookies);
	try {
		const { configured, discussion } = await findAnnotationDiscussion(params.slug, session?.token);
		const payload: AnnotationsResponse = {
			slug: params.slug,
			discussionTitle: formatDiscussionTitle(params.slug),
			discussionUrl: discussion?.url ?? null,
			annotations: discussion?.annotations ?? [],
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
		const message = err instanceof Error ? err.message : '加载批注失败';
		error(502, message);
	}
};

export const POST: RequestHandler = async ({ params, request, cookies }) => {
	const post = await getPost(params.slug);
	if (!post) error(404, '文章不存在');

	const session = readSession(cookies);
	if (!session) {
		error(401, '请先使用 GitHub 登录后再发布批注');
	}

	let payload: {
		selectedText?: string;
		prefix?: string;
		suffix?: string;
		comment?: string;
		replyToId?: string;
	};
	try {
		payload = await request.json();
	} catch {
		error(400, '请求格式无效');
	}

	const comment = (payload.comment ?? '').trim();
	if (!comment || comment.length > 4000) {
		error(400, '批注内容不能为空，且不能超过 4000 字');
	}

	try {
		const discussion = await ensureAnnotationDiscussion({
			slug: params.slug,
			postTitle: post.meta.title,
			userToken: session.token
		});

		if (payload.replyToId) {
			const createdReply = await addAnnotationComment({
				discussionId: discussion.id,
				body: comment,
				replyToId: payload.replyToId,
				userToken: session.token
			});
			return json(
				{
					discussionUrl: discussion.url,
					reply: {
						id: createdReply.id,
						body: createdReply.body,
						createdAt: createdReply.createdAt,
						url: createdReply.url,
						author: {
							login: createdReply.author?.login ?? session.user.login,
							avatarUrl: createdReply.author?.avatarUrl ?? session.user.avatarUrl,
							url: createdReply.author?.url ?? session.user.url
						}
					}
				},
				{ status: 201 }
			);
		}

		const selectedText = (payload.selectedText ?? '').trim();
		if (selectedText.length < 2 || selectedText.length > 500) {
			error(400, '选中的文字长度需在 2 到 500 字之间');
		}

		const postUrl = `${site.url}/blog/${params.slug}`;
		const fragmentUrl = buildTextFragmentUrl(postUrl, {
			exact: selectedText,
			prefix: payload.prefix?.trim() || undefined,
			suffix: payload.suffix?.trim() || undefined
		});

		const markdownBody = formatAnnotationComment({
			selectedText,
			comment,
			fragmentUrl
		});

		const created = await addAnnotationComment({
			discussionId: discussion.id,
			body: markdownBody,
			userToken: session.token
		});

		const parsed = parseAnnotationComment(created.body);
		return json(
			{
				discussionUrl: discussion.url,
				annotation: {
					id: created.id,
					quote: parsed.quote,
					comment: parsed.comment,
					fragmentUrl: parsed.fragmentUrl,
					anchor: parsed.anchor,
					createdAt: created.createdAt,
					url: created.url,
					author: {
						login: created.author?.login ?? session.user.login,
						avatarUrl: created.author?.avatarUrl ?? session.user.avatarUrl,
						url: created.author?.url ?? session.user.url
					},
					replies: []
				}
			},
			{ status: 201 }
		);
	} catch (err) {
		const message = err instanceof Error ? err.message : '发布批注失败';
		error(502, message);
	}
};
