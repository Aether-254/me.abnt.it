import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';
import { site } from '$lib/site';
import {
	formatDiscussionBody,
	formatDiscussionTitle,
	parseAnnotationComment
} from '$lib/annotations/format';
import type {
	Annotation,
	AnnotationUser,
	DiscussionComment,
	DiscussionReply,
	ReactionContent,
	ReactionGroup
} from '$lib/annotations/types';

const REPO_OWNER = 'Aether-254';
const REPO_NAME = 'me.abnt.it';
const REPO_ID = 'R_kgDOUjpyAA';
const DEFAULT_CATEGORY_ID = 'DIC_kwDOUjpyAM4DLgPc';
const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql';

export const ALLOWED_REACTIONS: ReactionContent[] = [
	'THUMBS_UP',
	'THUMBS_DOWN',
	'LAUGH',
	'HOORAY',
	'CONFUSED',
	'HEART',
	'ROCKET',
	'EYES'
];

export interface RawReactionGroup {
	content: string;
	viewerHasReacted: boolean;
	reactors?: { totalCount: number };
}

interface RawAuthor {
	login?: string;
	avatarUrl?: string;
	url?: string;
}

interface RawReplyNode {
	id: string;
	body: string;
	bodyHTML?: string;
	createdAt: string;
	url: string;
	author: RawAuthor | null;
	reactionGroups?: RawReactionGroup[];
}

interface RawCommentNode {
	id: string;
	body: string;
	bodyHTML: string;
	createdAt: string;
	url: string;
	author: RawAuthor | null;
	reactionGroups?: RawReactionGroup[];
	replies?: { nodes?: RawReplyNode[] };
}

interface RawDiscussionNode {
	id: string;
	number: number;
	title: string;
	body: string;
	url: string;
	reactionGroups?: RawReactionGroup[];
	comments?: { nodes?: RawCommentNode[] };
}

export interface AnnotationDiscussionRecord {
	id: string;
	number: number;
	title: string;
	url: string;
	annotations: Annotation[];
}

export interface CommentDiscussionRecord {
	id: string;
	number: number;
	title: string;
	url: string;
	reactions: ReactionGroup[];
	comments: DiscussionComment[];
}

export function sha1Hex(input: string): string {
	return crypto.createHash('sha1').update(input, 'utf8').digest('hex');
}

export function formatCommentDiscussionTitle(slug: string): string {
	return `/blog/${slug}`;
}

export function formatCommentDiscussionBody(
	slug: string,
	summary: string,
	postUrl: string,
	sha1: string
): string {
	const term = formatCommentDiscussionTitle(slug);
	const desc = summary ? `\n\n${summary}` : '';
	return `# ${term}${desc}\n\n${postUrl}\n\n<!-- sha1: ${sha1} -->`;
}

function getAnnotationsCategoryId(): string {
	return env.GITHUB_ANNOTATIONS_CATEGORY_ID || DEFAULT_CATEGORY_ID;
}

function getCommentsCategoryId(): string {
	return env.GITHUB_COMMENTS_CATEGORY_ID || DEFAULT_CATEGORY_ID;
}

function getReadToken(userToken?: string): string | null {
	return userToken || env.GITHUB_TOKEN || null;
}

function normalizeAuthor(author: RawAuthor | null): AnnotationUser {
	return {
		login: author?.login ?? 'ghost',
		avatarUrl: author?.avatarUrl ?? 'https://avatars.githubusercontent.com/u/10137?v=4',
		url: author?.url ?? 'https://github.com/ghost'
	};
}

function normalizeReactions(groups?: RawReactionGroup[]): ReactionGroup[] {
	const byContent = new Map<ReactionContent, ReactionGroup>();
	for (const content of ALLOWED_REACTIONS) {
		byContent.set(content, { content, count: 0, viewerHasReacted: false });
	}
	for (const g of groups ?? []) {
		if (ALLOWED_REACTIONS.includes(g.content as ReactionContent)) {
			byContent.set(g.content as ReactionContent, {
				content: g.content as ReactionContent,
				count: g.reactors?.totalCount ?? 0,
				viewerHasReacted: Boolean(g.viewerHasReacted)
			});
		}
	}
	return ALLOWED_REACTIONS.map((c) => byContent.get(c)!);
}

function mapReply(r: RawReplyNode): DiscussionReply {
	return {
		id: r.id,
		body: r.body,
		bodyHTML: r.bodyHTML,
		createdAt: r.createdAt,
		url: r.url,
		author: normalizeAuthor(r.author),
		reactions: normalizeReactions(r.reactionGroups)
	};
}

function mapAnnotationDiscussion(node: RawDiscussionNode): AnnotationDiscussionRecord {
	const annotations: Annotation[] = (node.comments?.nodes ?? []).map((c) => {
		const parsed = parseAnnotationComment(c.body);
		return {
			id: c.id,
			quote: parsed.quote,
			comment: parsed.comment,
			fragmentUrl: parsed.fragmentUrl,
			anchor: parsed.anchor,
			createdAt: c.createdAt,
			url: c.url,
			author: normalizeAuthor(c.author),
			reactions: normalizeReactions(c.reactionGroups),
			replies: (c.replies?.nodes ?? []).map(mapReply)
		};
	});
	return {
		id: node.id,
		number: node.number,
		title: node.title,
		url: node.url,
		annotations
	};
}

function mapCommentDiscussion(node: RawDiscussionNode): CommentDiscussionRecord {
	const comments: DiscussionComment[] = (node.comments?.nodes ?? []).map((c) => ({
		id: c.id,
		body: c.body,
		bodyHTML: c.bodyHTML,
		createdAt: c.createdAt,
		url: c.url,
		author: normalizeAuthor(c.author),
		reactions: normalizeReactions(c.reactionGroups),
		replies: (c.replies?.nodes ?? []).map(mapReply)
	}));
	return {
		id: node.id,
		number: node.number,
		title: node.title,
		url: node.url,
		reactions: normalizeReactions(node.reactionGroups),
		comments
	};
}

async function githubGraphQL<T>(
	token: string,
	query: string,
	variables: Record<string, unknown>
): Promise<T> {
	const res = await fetch(GITHUB_GRAPHQL_URL, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json',
			'User-Agent': 'me.abnt.it-discussions'
		},
		body: JSON.stringify({ query, variables })
	});

	if (!res.ok) {
		const text = await res.text().catch(() => '');
		throw new Error(`GitHub GraphQL HTTP ${res.status}: ${text.slice(0, 200)}`);
	}

	const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
	if (json.errors?.length) {
		throw new Error(json.errors.map((e) => e.message).join('; '));
	}
	if (!json.data) {
		throw new Error('GitHub GraphQL returned empty data');
	}
	return json.data;
}

const REACTION_GROUP_FIELDS = `
	reactionGroups {
		content
		viewerHasReacted
		reactors { totalCount }
	}
`;

const DISCUSSION_FIELDS = `
	id
	number
	title
	body
	url
	${REACTION_GROUP_FIELDS}
	comments(first: 100) {
		nodes {
			id
			body
			bodyHTML
			createdAt
			url
			author {
				login
				avatarUrl
				url
			}
			${REACTION_GROUP_FIELDS}
			replies(first: 50) {
				nodes {
					id
					body
					bodyHTML
					createdAt
					url
					author {
						login
						avatarUrl
						url
					}
					${REACTION_GROUP_FIELDS}
				}
			}
		}
	}
`;

const SEARCH_DISCUSSION_QUERY = `
query FindDiscussion($searchQuery: String!) {
	search(type: DISCUSSION, first: 10, query: $searchQuery) {
		nodes {
			... on Discussion {
				${DISCUSSION_FIELDS}
			}
		}
	}
}
`;

const RECENT_DISCUSSIONS_QUERY = `
query RecentDiscussions($owner: String!, $name: String!) {
	repository(owner: $owner, name: $name) {
		discussions(first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
			nodes {
				${DISCUSSION_FIELDS}
			}
		}
	}
}
`;

const CREATE_DISCUSSION_MUTATION = `
mutation CreateDiscussion($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
	createDiscussion(input: {
		repositoryId: $repositoryId
		categoryId: $categoryId
		title: $title
		body: $body
	}) {
		discussion {
			${DISCUSSION_FIELDS}
		}
	}
}
`;

const ADD_COMMENT_MUTATION = `
mutation AddDiscussionComment($discussionId: ID!, $body: String!, $replyToId: ID) {
	addDiscussionComment(input: {
		discussionId: $discussionId
		body: $body
		replyToId: $replyToId
	}) {
		comment {
			id
			body
			bodyHTML
			createdAt
			url
			author {
				login
				avatarUrl
				url
			}
			${REACTION_GROUP_FIELDS}
		}
	}
}
`;

const ADD_REACTION_MUTATION = `
mutation AddReaction($subjectId: ID!, $content: ReactionContent!) {
	addReaction(input: { subjectId: $subjectId, content: $content }) {
		reaction { content }
	}
}
`;

const REMOVE_REACTION_MUTATION = `
mutation RemoveReaction($subjectId: ID!, $content: ReactionContent!) {
	removeReaction(input: { subjectId: $subjectId, content: $content }) {
		reaction { content }
	}
}
`;

function matchesDiscussion(
	node: RawDiscussionNode | null | undefined,
	expectedTitle: string,
	sha: string
): node is RawDiscussionNode {
	if (!node?.id) return false;
	const marker = `<!-- sha1: ${sha} -->`;
	return node.body.includes(marker) || node.title === expectedTitle;
}

async function findRawDiscussionByTerm(
	expectedTitle: string,
	userToken?: string
): Promise<{ configured: boolean; node: RawDiscussionNode | null }> {
	const token = getReadToken(userToken);
	if (!token) return { configured: false, node: null };

	const sha = sha1Hex(expectedTitle);
	const searchQuery = `repo:${REPO_OWNER}/${REPO_NAME} in:title "${expectedTitle}"`;

	const searchData = await githubGraphQL<{
		search: { nodes: (RawDiscussionNode | null)[] };
	}>(token, SEARCH_DISCUSSION_QUERY, { searchQuery });

	const hit = searchData.search.nodes.find((n) => matchesDiscussion(n, expectedTitle, sha));
	if (hit) return { configured: true, node: hit };

	const recentData = await githubGraphQL<{
		repository: { discussions: { nodes: RawDiscussionNode[] } } | null;
	}>(token, RECENT_DISCUSSIONS_QUERY, { owner: REPO_OWNER, name: REPO_NAME });

	const recentHit = recentData.repository?.discussions.nodes.find((n) =>
		matchesDiscussion(n, expectedTitle, sha)
	);
	return { configured: true, node: recentHit ?? null };
}

export async function findAnnotationDiscussion(
	slug: string,
	userToken?: string
): Promise<{ configured: boolean; discussion: AnnotationDiscussionRecord | null }> {
	const expectedTitle = formatDiscussionTitle(slug);
	const { configured, node } = await findRawDiscussionByTerm(expectedTitle, userToken);
	return {
		configured,
		discussion: node ? mapAnnotationDiscussion(node) : null
	};
}

export async function ensureAnnotationDiscussion(params: {
	slug: string;
	postTitle: string;
	userToken: string;
}): Promise<AnnotationDiscussionRecord> {
	const existing = await findAnnotationDiscussion(params.slug, params.userToken);
	if (existing.discussion) return existing.discussion;

	const title = formatDiscussionTitle(params.slug);
	const sha = sha1Hex(title);
	const postUrl = `${site.url}/blog/${params.slug}`;
	const body = formatDiscussionBody(params.postTitle, postUrl, sha);

	const creatorToken = env.GITHUB_TOKEN || params.userToken;
	const created = await githubGraphQL<{
		createDiscussion: { discussion: RawDiscussionNode };
	}>(creatorToken, CREATE_DISCUSSION_MUTATION, {
		repositoryId: REPO_ID,
		categoryId: getAnnotationsCategoryId(),
		title,
		body
	});

	return mapAnnotationDiscussion(created.createDiscussion.discussion);
}

export async function findCommentDiscussion(
	slug: string,
	userToken?: string
): Promise<{ configured: boolean; discussion: CommentDiscussionRecord | null }> {
	const expectedTitle = formatCommentDiscussionTitle(slug);
	const { configured, node } = await findRawDiscussionByTerm(expectedTitle, userToken);
	return {
		configured,
		discussion: node ? mapCommentDiscussion(node) : null
	};
}

export async function ensureCommentDiscussion(params: {
	slug: string;
	summary: string;
	userToken: string;
}): Promise<CommentDiscussionRecord> {
	const existing = await findCommentDiscussion(params.slug, params.userToken);
	if (existing.discussion) return existing.discussion;

	const title = formatCommentDiscussionTitle(params.slug);
	const sha = sha1Hex(title);
	const postUrl = `${site.url}/blog/${params.slug}`;
	const body = formatCommentDiscussionBody(params.slug, params.summary, postUrl, sha);

	const creatorToken = env.GITHUB_TOKEN || params.userToken;
	const created = await githubGraphQL<{
		createDiscussion: { discussion: RawDiscussionNode };
	}>(creatorToken, CREATE_DISCUSSION_MUTATION, {
		repositoryId: REPO_ID,
		categoryId: getCommentsCategoryId(),
		title,
		body
	});

	return mapCommentDiscussion(created.createDiscussion.discussion);
}

export async function addDiscussionComment(params: {
	discussionId: string;
	body: string;
	userToken: string;
	replyToId?: string;
}): Promise<DiscussionReply> {
	const result = await githubGraphQL<{
		addDiscussionComment: { comment: RawReplyNode };
	}>(params.userToken, ADD_COMMENT_MUTATION, {
		discussionId: params.discussionId,
		body: params.body,
		replyToId: params.replyToId ?? null
	});
	return mapReply(result.addDiscussionComment.comment);
}

export async function toggleDiscussionReaction(params: {
	subjectId: string;
	content: ReactionContent;
	active: boolean;
	userToken: string;
}): Promise<void> {
	const mutation = params.active ? ADD_REACTION_MUTATION : REMOVE_REACTION_MUTATION;
	await githubGraphQL(params.userToken, mutation, {
		subjectId: params.subjectId,
		content: params.content
	});
}
