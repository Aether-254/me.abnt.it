import type { Annotation, TextFragmentAnchor } from './types';

export interface CapturedSelection {
	exact: string;
	prefix: string;
	suffix: string;
	rect: { top: number; left: number; width: number; height: number };
}

interface TextSegment {
	node: Text;
	start: number;
	end: number;
}

const CONTEXT_LENGTH = 16;
const MIN_SELECTION_LENGTH = 1;
const MAX_SELECTION_LENGTH = 500;
const BLOCK_SELECTOR = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dt, dd, figcaption, pre';
const WORD_CHAR = /[A-Za-z0-9_]/;

function collectTextIndex(root: HTMLElement): { text: string; segments: TextSegment[] } {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
		acceptNode(node) {
			const parent = node.parentElement;
			if (!parent) return NodeFilter.FILTER_REJECT;
			if (parent.closest('script, style, noscript, [data-annotation-ui]')) {
				return NodeFilter.FILTER_REJECT;
			}
			return node.nodeValue && node.nodeValue.length > 0
				? NodeFilter.FILTER_ACCEPT
				: NodeFilter.FILTER_SKIP;
		}
	});

	const segments: TextSegment[] = [];
	let text = '';
	let current = walker.nextNode();
	while (current) {
		const textNode = current as Text;
		const val = textNode.nodeValue ?? '';
		const start = text.length;
		text += val;
		segments.push({ node: textNode, start, end: text.length });
		current = walker.nextNode();
	}
	return { text, segments };
}

function closestBlock(node: Node, root: HTMLElement): HTMLElement {
	const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
	if (!el) return root;
	const block = el.closest<HTMLElement>(BLOCK_SELECTOR);
	return block && root.contains(block) ? block : root;
}

function getOffsetInRoot(
	segments: TextSegment[],
	container: Node,
	offset: number
): number | null {
	if (container.nodeType === Node.TEXT_NODE) {
		const seg = segments.find((s) => s.node === container);
		return seg ? seg.start + offset : null;
	}
	const children = container.childNodes;
	const targetNode = children[offset] ?? children[children.length - 1];
	if (!targetNode) return null;
	for (const seg of segments) {
		const rel = targetNode.compareDocumentPosition(seg.node);
		if (
			seg.node === targetNode ||
			(rel & Node.DOCUMENT_POSITION_CONTAINED_BY) !== 0 ||
			(rel & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
		) {
			return seg.start;
		}
	}
	return segments.length ? segments[segments.length - 1].end : null;
}

/**
 * Trim prefix/suffix to <= CONTEXT_LENGTH without slicing an ASCII/alphanumeric word in half,
 * because Chromium's Scroll-to-Text-Fragment requires word boundaries on prefix/suffix.
 */
function trimContext(raw: string, fromEnd: boolean): string {
	const collapsed = raw.replace(/\s+/g, ' ').trim();
	if (collapsed.length <= CONTEXT_LENGTH) return collapsed;

	if (fromEnd) {
		let cut = collapsed.length - CONTEXT_LENGTH;
		if (cut > 0 && WORD_CHAR.test(collapsed[cut - 1]) && WORD_CHAR.test(collapsed[cut])) {
			while (cut < collapsed.length && WORD_CHAR.test(collapsed[cut])) cut++;
		}
		return collapsed.slice(cut).trim();
	}

	let cut = CONTEXT_LENGTH;
	if (cut < collapsed.length && WORD_CHAR.test(collapsed[cut - 1]) && WORD_CHAR.test(collapsed[cut])) {
		while (cut > 0 && WORD_CHAR.test(collapsed[cut - 1])) cut--;
	}
	return collapsed.slice(0, cut).trim();
}

export function captureSelection(root: HTMLElement): CapturedSelection | null {
	const selection = window.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

	const range = selection.getRangeAt(0);
	if (!root.contains(range.commonAncestorContainer)) return null;

	const rawText = selection.toString();
	const exact = rawText
		.split(/\r?\n/)
		.map((line) => line.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n');
	if (exact.length < MIN_SELECTION_LENGTH || exact.length > MAX_SELECTION_LENGTH) return null;

	const rect = range.getBoundingClientRect();
	if (rect.width === 0 && rect.height === 0) return null;

	// Scope prefix strictly to the start block and suffix strictly to the end block
	// so Chromium Scroll-to-Text-Fragment never crosses a block boundary.
	const startBlock = closestBlock(range.startContainer, root);
	const endBlock = closestBlock(range.endContainer, root);

	const startIndex = collectTextIndex(startBlock);
	const startOffset = getOffsetInRoot(startIndex.segments, range.startContainer, range.startOffset);
	const prefix =
		startOffset !== null
			? trimContext(startIndex.text.slice(Math.max(0, startOffset - 48), startOffset), true)
			: '';

	const endIndex = startBlock === endBlock ? startIndex : collectTextIndex(endBlock);
	const endOffset = getOffsetInRoot(endIndex.segments, range.endContainer, range.endOffset);
	const suffix =
		endOffset !== null
			? trimContext(endIndex.text.slice(endOffset, Math.min(endIndex.text.length, endOffset + 48)), false)
			: '';

	return {
		exact,
		prefix,
		suffix,
		rect: {
			top: rect.top,
			left: rect.left,
			width: rect.width,
			height: rect.height
		}
	};
}

function buildNormalizedMap(text: string): { norm: string; map: number[] } {
	let norm = '';
	const map: number[] = [];
	let prevSpace = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		const isSpace = /\s/.test(ch);
		if (isSpace) {
			if (!prevSpace && norm.length > 0) {
				norm += ' ';
				map.push(i);
			}
			prevSpace = true;
		} else {
			norm += ch;
			map.push(i);
			prevSpace = false;
		}
	}
	return { norm, map };
}

function findAnchorRange(
	text: string,
	anchor: TextFragmentAnchor
): { start: number; end: number } | null {
	const needle = anchor.exact.replace(/\s+/g, ' ').trim();
	if (!needle) return null;

	const { norm, map } = buildNormalizedMap(text);
	const candidates: number[] = [];
	let pos = norm.indexOf(needle);
	while (pos !== -1) {
		candidates.push(pos);
		pos = norm.indexOf(needle, pos + 1);
	}
	if (!candidates.length) return null;

	let best = candidates[0];
	if (candidates.length > 1 && (anchor.prefix || anchor.suffix)) {
		const normPrefix = anchor.prefix?.replace(/\s+/g, ' ').trim() ?? '';
		const normSuffix = anchor.suffix?.replace(/\s+/g, ' ').trim() ?? '';
		let bestScore = -1;

		for (const idx of candidates) {
			let score = 0;
			if (normPrefix) {
				const before = norm.slice(Math.max(0, idx - normPrefix.length - 8), idx).trimEnd();
				if (before.endsWith(normPrefix)) score += 2;
				else if (before.includes(normPrefix.slice(-6))) score += 1;
			}
			if (normSuffix) {
				const after = norm
					.slice(idx + needle.length, idx + needle.length + normSuffix.length + 8)
					.trimStart();
				if (after.startsWith(normSuffix)) score += 2;
				else if (after.includes(normSuffix.slice(0, 6))) score += 1;
			}
			if (score > bestScore) {
				bestScore = score;
				best = idx;
			}
		}
	}

	const start = map[best];
	const lastNormIdx = best + needle.length - 1;
	const end = (map[lastNormIdx] ?? start) + 1;
	return { start, end };
}

export function clearAnnotationHighlights(root: HTMLElement): void {
	const marks = root.querySelectorAll('mark.annotation-mark');
	for (const mark of marks) {
		const parent = mark.parentNode;
		if (!parent) continue;
		while (mark.firstChild) {
			parent.insertBefore(mark.firstChild, mark);
		}
		parent.removeChild(mark);
		parent.normalize();
	}
}

export function applyAnnotationHighlights(
	root: HTMLElement,
	annotations: Annotation[]
): Map<string, HTMLElement> {
	clearAnnotationHighlights(root);
	const firstMarkById = new Map<string, HTMLElement>();
	if (!annotations.length) return firstMarkById;

	const { text, segments } = collectTextIndex(root);
	const matches: { start: number; end: number; id: string }[] = [];

	for (const ann of annotations) {
		const anchor = ann.anchor ?? (ann.quote ? { exact: ann.quote } : null);
		if (!anchor) continue;
		const range = findAnchorRange(text, anchor);
		if (range && range.end > range.start) {
			matches.push({ ...range, id: ann.id });
		}
	}

	if (!matches.length) return firstMarkById;

	const points = new Set<number>();
	for (const m of matches) {
		points.add(m.start);
		points.add(m.end);
	}
	const sortedPoints = Array.from(points).sort((a, b) => a - b);

	const slices: { start: number; end: number; ids: string[] }[] = [];
	for (let i = 0; i < sortedPoints.length - 1; i++) {
		const start = sortedPoints[i];
		const end = sortedPoints[i + 1];
		const ids = matches.filter((m) => m.start <= start && m.end >= end).map((m) => m.id);
		if (ids.length) {
			slices.push({ start, end, ids });
		}
	}

	for (let sIdx = segments.length - 1; sIdx >= 0; sIdx--) {
		const seg = segments[sIdx];
		const overlapping = slices
			.filter((sl) => sl.end > seg.start && sl.start < seg.end)
			.sort((a, b) => b.start - a.start);

		if (!overlapping.length) continue;

		let currentNode = seg.node;
		for (const sl of overlapping) {
			const localStart = Math.max(0, sl.start - seg.start);
			const localEnd = Math.min(seg.end - seg.start, sl.end - seg.start);
			if (localEnd <= localStart) continue;

			if (localEnd < currentNode.length) {
				currentNode.splitText(localEnd);
			}
			const targetNode = localStart > 0 ? currentNode.splitText(localStart) : currentNode;
			const mark = document.createElement('mark');
			mark.className = 'annotation-mark';
			mark.dataset.annotationIds = sl.ids.join(',');
			mark.setAttribute('role', 'button');
			mark.setAttribute('tabindex', '0');
			mark.setAttribute('aria-label', `查看 ${sl.ids.length} 条批注`);

			targetNode.parentNode?.insertBefore(mark, targetNode);
			mark.appendChild(targetNode);

			for (const id of sl.ids) {
				firstMarkById.set(id, mark);
			}
		}
	}

	return firstMarkById;
}
