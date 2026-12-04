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

export interface AnnotationReply {
	id: string;
	body: string;
	createdAt: string;
	url: string;
	author: AnnotationUser;
}

export interface Annotation {
	id: string;
	quote: string;
	comment: string;
	fragmentUrl: string | null;
	anchor: TextFragmentAnchor | null;
	createdAt: string;
	url: string;
	author: AnnotationUser;
	replies: AnnotationReply[];
}

export interface AnnotationsResponse {
	slug: string;
	discussionTitle: string;
	discussionUrl: string | null;
	annotations: Annotation[];
	configured: boolean;
}
