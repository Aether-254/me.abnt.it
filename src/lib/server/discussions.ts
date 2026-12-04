import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';
import { site } from '$lib/site';
import {
	formatDiscussionBody,
	formatDiscussionTitle,
	parseAnnotationComment
} from '$lib/annotations/format';
import type { Annotation, AnnotationReply, AnnotationUser } from '$lib/annotations/types';

const REPO_OWNER = 'Aether-254';
const REPO_NAME = 'me.abnt.it';
const REPO_ID = 'R_kgDOUjpyAA';
const DEFAULT_CATEGORY_ID = 'DIC_kwDOUjpyAM4DLgPc';
const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql';

export interface DiscussionRecord {
	id: string;
	number: number;
	title: string;
	url: string;
	annotations: Annotation[];
}

interface RawAuthor {
	login?: string;
	avatarUrl?: string;
	url?: string;
}

interface RawReplyNode {
	id: string;
	body: string;
	createdAt: string;
	url: string;
	author: RawAuthor | null;
}

interface RawCommentNode {
	id: string;
	body: string;
	createdAt: string;
	url: string;
	author: RawAuthor | null;
	replies?: { nodes?: RawReplyNode[] };
}

interface RawDiscussionNode {
	id: string;
	number: number;
	title: string;
	body: string;
	url: string;
	comments?: { nodes?: RawCommentNode[] };
}

export function sha1Hex(input: string): string {
	return crypto.createHash('sha1').update(input, 'utf8').digest('hex');
}

function getCategoryId(): string {
	return env.GITHUB_ANNOTATIONS_CATEGORY_ID || DEFAULT_CATEGORY_ID;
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

function mapDiscussion(node: RawDiscussionNode): DiscussionRecord {
	const commentNodes = node.comments?.nodes ?? [];
	const annotations: Annotation[] = commentNodes.map((c) => {
		const parsed = parseAnnotationComment(c.body);
		const replies: AnnotationReply[] = (c.replies?.nodes ?? []).map((r) => ({
			id: r.id,
			body: r.body,
			createdAt: r.createdAt,
			url: r.url,
			author: normalizeAuthor(r.author)
		}));
		return {
			id: c.id,
			quote: parsed.quote,
			comment: parsed.comment,
			fragmentUrl: parsed.fragmentUrl,
			anchor: parsed.anchor,
			createdAt: c.createdAt,
			url: c.url,
			author: normalizeAuthor(c.author),
			replies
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
			'User-Agent': 'me.abnt.it-annotations'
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

const DISCUSSION_FIELDS = `
	id
	number
	title
	body
	url
	comments(first: 100) {
		nodes {
			id
			body
			createdAt
			url
			author {
				login
				avatarUrl
				url
			}
			replies(first: 50) {
				nodes {
					id
					body
					createdAt
					url
					author {
						login
						avatarUrl
						url
					}
				}
			}
		}
	}
`;

const SEARCH_DISCUSSION_QUERY = `
query FindAnnotationDiscussion($searchQuery: String!) {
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
query RecentAnnotationDiscussions($owner: String!, $name: String!) {
	repository(owner: $owner, name: $name) {
		discussions(first: 25, orderBy: { field: CREATED_AT, direction: DESC }) {
			nodes {
				${DISCUSSION_FIELDS}
			}
		}
	}
}
`;

const CREATE_DISCUSSION_MUTATION = `
mutation CreateAnnotationDiscussion($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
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
mutation AddAnnotationComment($discussionId: ID!, $body: String!, $replyToId: ID) {
	addDiscussionComment(input: {
		discussionId: $discussionId
		body: $body
		replyToId: $replyToId
	}) {
		comment {
			id
			body
			createdAt
			url
			author {
				login
				avatarUrl
				url
			}
		}
	}
}
`;

function matchesDiscussion(node: RawDiscussionNode | null | undefined, expectedTitle: string, sha: string): node is RawDiscussionNode {
	if (!node?.id) return false;
	const marker = `<!-- sha1: ${sha} -->`;
	return node.body.includes(marker) || node.title === expectedTitle;
}

export async function findAnnotationDiscussion(
	slug: string,
	userToken?: string
): Promise<{ configured: boolean; discussion: DiscussionRecord | null }> {
	const token = getReadToken(userToken);
	if (!token) {
		return { configured: false, discussion: null };
	}

	const expectedTitle = formatDiscussionTitle(slug);
	const sha = sha1Hex(expectedTitle);
	const searchQuery = `repo:${REPO_OWNER}/${REPO_NAME} in:title "${expectedTitle}"`;

	const searchData = await githubGraphQL<{
		search: { nodes: (RawDiscussionNode | null)[] };
	}>(token, SEARCH_DISCUSSION_QUERY, { searchQuery });

	const hit = searchData.search.nodes.find((n) => matchesDiscussion(n, expectedTitle, sha));
	if (hit) {
		return { configured: true, discussion: mapDiscussion(hit) };
	}

	// Fallback to recent discussions to avoid GitHub search indexing lag right after creation
	const recentData = await githubGraphQL<{
		repository: { discussions: { nodes: RawDiscussionNode[] } } | null;
	}>(token, RECENT_DISCUSSIONS_QUERY, { owner: REPO_OWNER, name: REPO_NAME });

	const recentHit = recentData.repository?.discussions.nodes.find((n) =>
		matchesDiscussion(n, expectedTitle, sha)
	);
	return {
		configured: true,
		discussion: recentHit ? mapDiscussion(recentHit) : null
	};
}

export async function ensureAnnotationDiscussion(params: {
	slug: string;
	postTitle: string;
	userToken: string;
}): Promise<DiscussionRecord> {
	const existing = await findAnnotationDiscussion(params.slug, params.userToken);
	if (existing.discussion) return existing.discussion;

	const title = formatDiscussionTitle(params.slug);
	const sha = sha1Hex(title);
	const postUrl = `${site.url}/blog/${params.slug}`;
	const body = formatDiscussionBody(params.postTitle, postUrl, sha);

	// Prefer site maintainer GITHUB_TOKEN so creating Discussions works even in Announcements category
	const creatorToken = env.GITHUB_TOKEN || params.userToken;
	const created = await githubGraphQL<{
		createDiscussion: { discussion: RawDiscussionNode };
	}>(creatorToken, CREATE_DISCUSSION_MUTATION, {
		repositoryId: REPO_ID,
		categoryId: getCategoryId(),
		title,
		body
	});

	return mapDiscussion(created.createDiscussion.discussion);
}

export async function addAnnotationComment(params: {
	discussionId: string;
	body: string;
	userToken: string;
	replyToId?: string;
}): Promise<RawReplyNode> {
	const result = await githubGraphQL<{
		addDiscussionComment: { comment: RawReplyNode };
	}>(params.userToken, ADD_COMMENT_MUTATION, {
		discussionId: params.discussionId,
		body: params.body,
		replyToId: params.replyToId ?? null
	});

	return result.addDiscussionComment.comment;
}
