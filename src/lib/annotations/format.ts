import type { TextFragmentAnchor } from './types';

export function formatDiscussionTitle(slug: string): string {
	return `annotations/${slug}`;
}

export function formatDiscussionBody(title: string, postUrl: string, sha1: string): string {
	return `[${title}](${postUrl}) 的中文批注，由 me.abnt.it 自动创建。\n\n<!-- sha1: ${sha1} -->`;
}

/**
 * Encode a Text Fragment directive component per WICG Scroll-to-Text Fragment spec.
 * Hyphens (-) must be percent-encoded because they delimit prefix/suffix.
 */
export function encodeTextFragmentComponent(text: string): string {
	return encodeURIComponent(text.trim().replace(/\s+/g, ' '))
		.replace(/-/g, '%2D')
		.replace(/,/g, '%2C');
}

export function buildTextFragmentUrl(postUrl: string, anchor: TextFragmentAnchor): string {
	const parts: string[] = [];
	const prefix = anchor.prefix?.trim();
	const exact = anchor.exact.trim();
	const suffix = anchor.suffix?.trim();

	if (prefix) {
		parts.push(`${encodeTextFragmentComponent(prefix)}-`);
	}
	const lines = exact
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length > 1) {
		parts.push(encodeTextFragmentComponent(lines[0]));
		parts.push(encodeTextFragmentComponent(lines[lines.length - 1]));
	} else {
		parts.push(encodeTextFragmentComponent(exact));
	}
	if (suffix) {
		parts.push(`-${encodeTextFragmentComponent(suffix)}`);
	}

	const cleanBase = postUrl.split('#')[0];
	return `${cleanBase}#:~:text=${parts.join(',')}`;
}

export function parseTextFragmentUrl(url: string): TextFragmentAnchor | null {
	const idx = url.indexOf('#:~:text=');
	if (idx === -1) return null;

	const raw = url.slice(idx + '#:~:text='.length).split('&')[0];
	if (!raw) return null;

	const tokens = raw.split(',');
	let prefix: string | undefined;
	let suffix: string | undefined;
	let startIdx = 0;
	let endIdx = tokens.length - 1;

	if (tokens[startIdx]?.endsWith('-') && startIdx < endIdx) {
		prefix = safeDecode(tokens[startIdx].slice(0, -1));
		startIdx++;
	}
	if (tokens[endIdx]?.startsWith('-') && endIdx > startIdx) {
		suffix = safeDecode(tokens[endIdx].slice(1));
		endIdx--;
	}

	const core = tokens.slice(startIdx, endIdx + 1).map(safeDecode).filter(Boolean);
	if (!core.length) return null;

	const exact = core.join(' ');
	return {
		exact,
		...(prefix ? { prefix } : {}),
		...(suffix ? { suffix } : {})
	};
}

function safeDecode(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

export function formatAnnotationComment(params: {
	selectedText: string;
	comment: string;
	fragmentUrl: string;
}): string {
	const quoted = params.selectedText
		.trim()
		.split(/\r?\n/)
		.map((line) => `> ${line}`)
		.join('\n');

	const note = params.comment.trim();
	return `${quoted}\n\n${note}\n\n<sub>[在 me.abnt.it 查看原文](${params.fragmentUrl})</sub>`;
}

export function parseAnnotationComment(body: string): {
	quote: string;
	comment: string;
	fragmentUrl: string | null;
	anchor: TextFragmentAnchor | null;
} {
	const normalized = body.replace(/\r\n/g, '\n').trim();
	let rest = normalized;

	// Extract trailing <sub>[...](url)</sub> link
	let fragmentUrl: string | null = null;
	const subRegex = /\n*<sub>\s*\[[^\]]*\]\((https?:\/\/[^\s)]+)\)\s*<\/sub>\s*$/i;
	const subMatch = rest.match(subRegex);
	if (subMatch) {
		fragmentUrl = subMatch[1];
		rest = rest.slice(0, subMatch.index).trim();
	}

	// Extract leading blockquote lines (> ...)
	const lines = rest.split('\n');
	const quoteLines: string[] = [];
	let i = 0;
	while (i < lines.length && /^\s*>/.test(lines[i])) {
		quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
		i++;
	}
	while (i < lines.length && lines[i].trim() === '') i++;

	const quote = quoteLines.join('\n').trim();
	const comment = lines.slice(i).join('\n').trim();
	const anchor = fragmentUrl
		? parseTextFragmentUrl(fragmentUrl)
		: quote
			? { exact: quote }
			: null;

	return {
		quote: quote || anchor?.exact || '',
		comment: comment || rest,
		fragmentUrl,
		anchor
	};
}
