export type ReactionContent = 'THUMBS_UP' | 'THUMBS_DOWN' | 'LAUGH' | 'HOORAY' | 'CONFUSED' | 'HEART' | 'ROCKET' | 'EYES';

export interface ReactionGroup {
	content: ReactionContent;
	count: number;
	viewerHasReacted: boolean;
}

export interface AnnotationUser {
	login: string;
	avatarUrl: string;
	url: string;
}

export interface TextFragmentAnchor {
	exact: string;
	prefix?: string;
	suffix?: string;
}

export interface DiscussionReply {
	id: string;
	body: string;
	bodyHTML?: string;
	createdAt: string;
	url: string;
	author: AnnotationUser;
	reactions?: ReactionGroup[];
}

export type AnnotationReply = DiscussionReply;

export interface Annotation {
	id: string;
	quote: string;
	comment: string;
	fragmentUrl: string | null;
	anchor: TextFragmentAnchor | null;
	createdAt: string;
	url: string;
	author: AnnotationUser;
	reactions: ReactionGroup[];
	replies: AnnotationReply[];
}

export interface AnnotationsResponse {
	slug: string;
	discussionId: string | null;
	discussionTitle: string;
	discussionUrl: string | null;
	annotations: Annotation[];
	configured: boolean;
}

export interface DiscussionComment {
	id: string;
	body: string;
	bodyHTML: string;
	createdAt: string;
	url: string;
	author: AnnotationUser;
	reactions: ReactionGroup[];
	replies: DiscussionReply[];
}

export interface CommentsResponse {
	slug: string;
	discussionId: string | null;
	discussionTitle: string;
	discussionUrl: string | null;
	reactions: ReactionGroup[];
	comments: DiscussionComment[];
	configured: boolean;
}
