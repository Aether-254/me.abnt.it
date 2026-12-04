<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/auth.svelte';
	import { site } from '$lib/site';
	import {
		applyAnnotationHighlights,
		captureSelection,
		clearAnnotationHighlights,
		type CapturedSelection
	} from '$lib/annotations/dom';
	import {
		buildTextFragmentUrl,
		formatAnnotationComment,
		formatDiscussionTitle
	} from '$lib/annotations/format';
	import type { Annotation, AnnotationsResponse, ReactionContent } from '$lib/annotations/types';

	let { slug, title }: { slug: string; title: string } = $props();

	const DRAFT_STORAGE_KEY = 'me_abnt_annotation_draft_v1';
	const FALLBACK_DISCUSSIONS_URL =
		'https://github.com/Aether-254/me.abnt.it/discussions/categories/announcements';

	const REACTION_EMOJI: Record<ReactionContent, string> = {
		THUMBS_UP: '👍',
		HEART: '❤️',
		HOORAY: '🎉',
		LAUGH: '😄',
		ROCKET: '🚀',
		EYES: '👀'
	};

	let annotations = $state<Annotation[]>([]);
	let discussionUrl = $state<string | null>(null);
	let loading = $state(true);

	// Bottom all-annotations section expand state
	let allExpanded = $state(true);

	// Floating "批注" pill state
	let floatingSelection = $state<CapturedSelection | null>(null);
	let pillPos = $state<{ top: number; left: number; below: boolean }>({
		top: 0,
		left: 0,
		below: false
	});

	// Drawer state: 'closed' | 'compose' | 'read'
	let drawerMode = $state<'closed' | 'compose' | 'read'>('closed');
	let draftSelection = $state<{ exact: string; prefix: string; suffix: string } | null>(null);
	let draftComment = $state('');
	let submitting = $state(false);

	// Reader state
	let selectedIds = $state<string[] | null>(null);
	let replyTargetId = $state<string | null>(null);
	let replyDraft = $state('');
	let replySubmitting = $state(false);

	// Inline "add another annotation on the same passage" composer inside reader drawer
	let inlineFollowupDraft = $state('');
	let inlineFollowupSubmitting = $state(false);

	// Non-blocking toast
	let toast = $state<{ message: string; kind: 'info' | 'error' } | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	let firstMarkById = new Map<string, HTMLElement>();

	const visibleAnnotations = $derived(
		selectedIds && selectedIds.length
			? annotations.filter((a) => selectedIds?.includes(a.id))
			: annotations
	);

	// Primary anchor of the currently viewed passage so users can add a 2nd/Nth annotation directly
	const activePassageAnchor = $derived.by(() => {
		if (!selectedIds || visibleAnnotations.length === 0) return null;
		const first = visibleAnnotations[0];
		const exact = first.anchor?.exact || first.quote;
		if (!exact) return null;
		return {
			exact,
			prefix: first.anchor?.prefix ?? '',
			suffix: first.anchor?.suffix ?? ''
		};
	});

	const postUrl = $derived(`${site.url}/blog/${slug}`);

	function showToast(message: string, kind: 'info' | 'error' = 'info') {
		clearTimeout(toastTimer);
		toast = { message, kind };
		toastTimer = setTimeout(() => {
			toast = null;
		}, 3200);
	}

	function getRoot(): HTMLElement | null {
		return document.querySelector<HTMLElement>('[data-annotation-root]');
	}

	function syncHighlights() {
		const root = getRoot();
		if (!root) return;
		firstMarkById = applyAnnotationHighlights(root, annotations);
		updateActiveMarkHighlight();
	}

	function updateActiveMarkHighlight() {
		const root = getRoot();
		if (!root) return;
		const activeSet = new Set(drawerMode === 'read' && selectedIds ? selectedIds : []);
		for (const mark of root.querySelectorAll<HTMLElement>('mark.annotation-mark')) {
			const ids = (mark.dataset.annotationIds ?? '').split(',').filter(Boolean);
			const isActive = ids.some((id) => activeSet.has(id));
			mark.dataset.active = isActive ? 'true' : 'false';
		}
	}

	function positionPill(sel: CapturedSelection) {
		const viewportWidth = window.innerWidth;
		const centerX = sel.rect.left + sel.rect.width / 2;
		const clampedX = Math.max(56, Math.min(viewportWidth - 56, centerX));
		const preferAbove = sel.rect.top > 72;
		const top = preferAbove ? sel.rect.top - 10 : sel.rect.bottom + 10;
		pillPos = { top, left: clampedX, below: !preferAbove };
	}

	function openComposerFromSelection() {
		if (!floatingSelection) return;
		draftSelection = {
			exact: floatingSelection.exact,
			prefix: floatingSelection.prefix,
			suffix: floatingSelection.suffix
		};
		floatingSelection = null;
		window.getSelection()?.removeAllRanges();
		drawerMode = 'compose';
	}

	function openReader(ids: string[] | null) {
		selectedIds = ids;
		replyTargetId = null;
		replyDraft = '';
		inlineFollowupDraft = '';
		drawerMode = 'read';
		updateActiveMarkHighlight();
	}

	function closeDrawer() {
		drawerMode = 'closed';
		selectedIds = null;
		replyTargetId = null;
		replyDraft = '';
		inlineFollowupDraft = '';
		updateActiveMarkHighlight();
	}

	function formatTime(iso: string): string {
		try {
			return new Date(iso).toLocaleDateString('zh-CN', {
				year: 'numeric',
				month: 'short',
				day: 'numeric'
			});
		} catch {
			return iso;
		}
	}

	function startGitHubLogin(pendingAnchor?: { exact: string; prefix: string; suffix: string }, pendingComment?: string) {
		const anchorToSave = pendingAnchor ?? draftSelection;
		const commentToSave = pendingComment ?? draftComment;
		if (anchorToSave) {
			try {
				sessionStorage.setItem(
					DRAFT_STORAGE_KEY,
					JSON.stringify({
						slug,
						...anchorToSave,
						comment: commentToSave
					})
				);
			} catch {
				// ignore storage errors
			}
		}
		auth.login();
	}

	async function copyManualMarkdown(
		anchor: { exact: string; prefix: string; suffix: string },
		commentText: string
	) {
		const fragmentUrl = buildTextFragmentUrl(postUrl, {
			exact: anchor.exact,
			prefix: anchor.prefix || undefined,
			suffix: anchor.suffix || undefined
		});
		const md = formatAnnotationComment({
			selectedText: anchor.exact,
			comment: commentText.trim() || '我的批注内容',
			fragmentUrl
		});
		try {
			await navigator.clipboard.writeText(md);
			showToast('已复制批注 Markdown，可直接粘贴到 GitHub 讨论区');
		} catch {
			showToast('复制失败，请手动选中复制', 'error');
		}
	}

	async function postNewAnnotation(
		anchor: { exact: string; prefix: string; suffix: string },
		commentText: string
	): Promise<Annotation | null> {
		const res = await fetch(`/api/annotations/${encodeURIComponent(slug)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				selectedText: anchor.exact,
				prefix: anchor.prefix,
				suffix: anchor.suffix,
				comment: commentText
			})
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			showToast(data.message ?? '发布批注失败，请稍后重试', 'error');
			return null;
		}
		if (data.discussionUrl) discussionUrl = data.discussionUrl;
		if (data.annotation) {
			const created = data.annotation as Annotation;
			annotations = [...annotations, created];
			syncHighlights();
			return created;
		}
		return null;
	}

	async function submitAnnotation(event: SubmitEvent) {
		event.preventDefault();
		if (!draftSelection || submitting) return;
		const comment = draftComment.trim();
		if (!comment) {
			showToast('请先输入批注内容', 'error');
			return;
		}

		submitting = true;
		try {
			const created = await postNewAnnotation(draftSelection, comment);
			if (created) {
				draftComment = '';
				draftSelection = null;
				openReader([created.id]);
				showToast('批注已发布到 GitHub Discussions');
			}
		} catch {
			showToast('网络异常，发布批注失败', 'error');
		} finally {
			submitting = false;
		}
	}

	async function submitFollowupAnnotation(event: SubmitEvent) {
		event.preventDefault();
		if (!activePassageAnchor || inlineFollowupSubmitting) return;
		const comment = inlineFollowupDraft.trim();
		if (!comment) {
			showToast('请先输入批注内容', 'error');
			return;
		}

		inlineFollowupSubmitting = true;
		try {
			const created = await postNewAnnotation(activePassageAnchor, comment);
			if (created) {
				inlineFollowupDraft = '';
				selectedIds = selectedIds ? [...selectedIds, created.id] : [created.id];
				updateActiveMarkHighlight();
				showToast('新批注已发布');
			}
		} catch {
			showToast('网络异常，发布批注失败', 'error');
		} finally {
			inlineFollowupSubmitting = false;
		}
	}

	async function submitReply(parentId: string, event: SubmitEvent) {
		event.preventDefault();
		if (replySubmitting) return;
		const body = replyDraft.trim();
		if (!body) {
			showToast('请输入回复内容', 'error');
			return;
		}

		replySubmitting = true;
		try {
			const res = await fetch(`/api/annotations/${encodeURIComponent(slug)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					comment: body,
					replyToId: parentId
				})
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				showToast(data.message ?? '发送回复失败', 'error');
				return;
			}
			if (data.reply) {
				annotations = annotations.map((a) =>
					a.id === parentId ? { ...a, replies: [...a.replies, data.reply] } : a
				);
				replyDraft = '';
				replyTargetId = null;
				showToast('回复已发布');
			}
		} catch {
			showToast('网络异常，回复发送失败', 'error');
		} finally {
			replySubmitting = false;
		}
	}

	async function toggleReaction(ann: Annotation, content: ReactionContent, currentlyActive: boolean) {
		if (!auth.user) {
			if (auth.oauthEnabled) auth.login();
			else showToast('请先登录 GitHub 后再回应', 'error');
			return;
		}
		const nextActive = !currentlyActive;
		annotations = annotations.map((a) =>
			a.id === ann.id
				? {
						...a,
						reactions: a.reactions.map((g) =>
							g.content === content
								? { ...g, viewerHasReacted: nextActive, count: Math.max(0, g.count + (nextActive ? 1 : -1)) }
								: g
						)
					}
				: a
		);
		try {
			const res = await fetch('/api/reactions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ subjectId: ann.id, content, active: nextActive })
			});
			if (!res.ok) throw new Error('failed');
		} catch {
			annotations = annotations.map((a) =>
				a.id === ann.id
					? {
							...a,
							reactions: a.reactions.map((g) =>
								g.content === content
									? { ...g, viewerHasReacted: currentlyActive, count: Math.max(0, g.count + (currentlyActive ? 1 : -1)) }
									: g
							)
						}
					: a
			);
			showToast('更新回应失败', 'error');
		}
	}

	function scrollToAnnotation(id: string) {
		const mark = firstMarkById.get(id);
		if (!mark) return;
		mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
		selectedIds = [id];
		updateActiveMarkHighlight();
	}

	onMount(() => {
		let cancelled = false;

		// Restore pending draft if returning from GitHub OAuth
		try {
			const savedRaw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
			if (savedRaw) {
				const saved = JSON.parse(savedRaw) as {
					slug?: string;
					exact?: string;
					prefix?: string;
					suffix?: string;
					comment?: string;
				};
				if (saved.slug === slug && saved.exact) {
					draftSelection = {
						exact: saved.exact,
						prefix: saved.prefix ?? '',
						suffix: saved.suffix ?? ''
					};
					draftComment = saved.comment ?? '';
					drawerMode = 'compose';
					sessionStorage.removeItem(DRAFT_STORAGE_KEY);
				}
			}
		} catch {
			// ignore
		}

		Promise.all([
			auth.load(),
			fetch(`/api/annotations/${encodeURIComponent(slug)}`)
				.then((r) => (r.ok ? (r.json() as Promise<AnnotationsResponse>) : null))
				.catch(() => null)
		]).then(([, annData]) => {
			if (cancelled) return;
			if (annData) {
				annotations = annData.annotations ?? [];
				discussionUrl = annData.discussionUrl ?? null;
				syncHighlights();
			}
			loading = false;
		});

		const refreshSelection = () => {
			if (drawerMode === 'compose') return;
			const root = getRoot();
			if (!root) return;
			const captured = captureSelection(root);
			if (captured) {
				floatingSelection = captured;
				positionPill(captured);
			} else {
				floatingSelection = null;
			}
		};

		let selectionTimer: ReturnType<typeof setTimeout>;
		const onSelectionTrigger = () => {
			clearTimeout(selectionTimer);
			selectionTimer = setTimeout(refreshSelection, 40);
		};

		const onScrollOrResize = () => {
			if (!floatingSelection) return;
			const root = getRoot();
			if (!root) return;
			const captured = captureSelection(root);
			if (captured) {
				floatingSelection = captured;
				positionPill(captured);
			} else {
				floatingSelection = null;
			}
		};

		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest('[data-annotation-ui]')) return;
			if (floatingSelection) floatingSelection = null;
		};

		const onRootClick = (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			const mark = target?.closest<HTMLElement>('mark.annotation-mark');
			if (!mark) return;
			const sel = window.getSelection();
			if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
			const ids = (mark.dataset.annotationIds ?? '').split(',').filter(Boolean);
			if (ids.length) {
				event.stopPropagation();
				openReader(ids);
			}
		};

		const onRootKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			const target = event.target as HTMLElement | null;
			const mark = target?.closest<HTMLElement>('mark.annotation-mark');
			if (!mark) return;
			const ids = (mark.dataset.annotationIds ?? '').split(',').filter(Boolean);
			if (ids.length) {
				event.preventDefault();
				openReader(ids);
			}
		};

		const onEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				if (drawerMode !== 'closed') closeDrawer();
				else if (floatingSelection) floatingSelection = null;
			}
		};

		const root = getRoot();
		document.addEventListener('mouseup', onSelectionTrigger);
		document.addEventListener('touchend', onSelectionTrigger);
		document.addEventListener('keyup', onSelectionTrigger);
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onEscape);
		window.addEventListener('scroll', onScrollOrResize, { passive: true });
		window.addEventListener('resize', onScrollOrResize, { passive: true });
		root?.addEventListener('click', onRootClick);
		root?.addEventListener('keydown', onRootKeyDown);

		return () => {
			cancelled = true;
			clearTimeout(selectionTimer);
			clearTimeout(toastTimer);
			document.removeEventListener('mouseup', onSelectionTrigger);
			document.removeEventListener('touchend', onSelectionTrigger);
			document.removeEventListener('keyup', onSelectionTrigger);
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onEscape);
			window.removeEventListener('scroll', onScrollOrResize);
			window.removeEventListener('resize', onScrollOrResize);
			root?.removeEventListener('click', onRootClick);
			root?.removeEventListener('keydown', onRootKeyDown);
			if (root) clearAnnotationHighlights(root);
		};
	});
</script>

<!-- Bottom "查看所有批注" Section (Giscus style, integrated right above Comments) -->
<section aria-labelledby="annotations-section-title" class="mx-auto max-w-3xl px-6 pb-8">
	<div class="border-t border-line pt-10">
		<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
			<div>
				<p class="eyebrow mb-1.5">划词即可批注</p>
				<h2 id="annotations-section-title" class="text-2xl font-semibold">
					批注{#if !loading}<span class="ml-2 font-sans text-sm font-normal text-muted">({annotations.length})</span>{/if}
				</h2>
			</div>
			<div class="flex items-center gap-3 text-sm">
				{#if !loading && annotations.length > 0}
					<button
						type="button"
						onclick={() => (allExpanded = !allExpanded)}
						class="cursor-pointer rounded-md border border-line bg-panel px-3 py-1 text-xs text-muted transition hover:border-accent hover:text-accent"
					>
						{allExpanded ? '收起全部批注' : `查看所有批注 (${annotations.length})`}
					</button>
				{/if}
				<a
					href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL}
					target="_blank"
					rel="noreferrer"
					class="text-xs text-muted hover:text-accent"
				>
					在 GitHub 查看 &nearr;
				</a>
			</div>
		</div>

		{#if loading}
			<p role="status" class="text-sm text-muted">正在加载批注…</p>
		{:else if annotations.length === 0}
			<p class="rounded-xl border border-line bg-panel px-4 py-3.5 text-sm text-muted">
				暂无批注。在上方文章中选中任意文字，点击弹出的「批注」按钮即可添加第一条批注。
			</p>
		{:else if allExpanded}
			<ol class="flex flex-col gap-3.5">
				{#each annotations as ann (ann.id)}
					<li class="overflow-hidden rounded-xl border border-line bg-panel">
						<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle px-4 py-2 text-xs">
							<div class="flex items-center gap-2">
								<a
									href={ann.author.url}
									target="_blank"
									rel="noreferrer"
									class="inline-flex items-center gap-2 font-medium text-fg hover:text-accent"
								>
									<img src={ann.author.avatarUrl} alt={ann.author.login} class="h-5 w-5 rounded-full" />
									<span>{ann.author.login}</span>
								</a>
								{#if ann.author.login === site.handle}
									<span class="rounded-full border border-accent/40 bg-accent-subtle px-2 py-0.5 text-[11px] font-medium text-accent">
										作者
									</span>
								{/if}
								<a href={ann.url} target="_blank" rel="noreferrer" class="text-muted hover:text-accent">
									{formatTime(ann.createdAt)}
								</a>
							</div>
							<div class="flex items-center gap-3">
								<button
									type="button"
									onclick={() => scrollToAnnotation(ann.id)}
									class="cursor-pointer text-muted hover:text-accent"
								>
									定位原文 ↑
								</button>
								<button
									type="button"
									onclick={() => openReader([ann.id])}
									class="cursor-pointer text-muted hover:text-accent"
								>
									展开 / 追加
								</button>
							</div>
						</div>

						<div class="px-4 py-3">
							{#if ann.quote}
								<button
									type="button"
									onclick={() => scrollToAnnotation(ann.id)}
									class="mb-2.5 block w-full cursor-pointer border-l-2 border-accent/70 pl-3 text-left text-xs leading-relaxed text-muted hover:text-fg"
								>
									{ann.quote}
								</button>
							{/if}
							<p class="whitespace-pre-wrap text-sm leading-relaxed text-fg">{ann.comment}</p>

							{#if ann.replies.length > 0}
								<div class="mt-2.5 flex items-center gap-2 text-xs text-muted">
									<span>{ann.replies.length} 条回复</span>
									<button
										type="button"
										onclick={() => openReader([ann.id])}
										class="cursor-pointer text-accent hover:underline"
									>
										查看回复
									</button>
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</section>

<!-- Floating "批注" pill button when text is selected (Figure 1) -->
{#if floatingSelection}
	<div
		data-annotation-ui
		class="fixed z-40 -translate-x-1/2 transition-opacity duration-150"
		class:-translate-y-full={!pillPos.below}
		style="top: {pillPos.top}px; left: {pillPos.left}px;"
	>
		<button
			type="button"
			onmousedown={(e) => e.preventDefault()}
			onclick={openComposerFromSelection}
			class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-fg px-3.5 py-1.5 text-xs font-medium text-bg shadow-lg ring-1 ring-black/10 transition-transform hover:scale-105 active:scale-95 dark:ring-white/15"
		>
			<svg
				aria-hidden="true"
				viewBox="0 0 20 20"
				fill="none"
				stroke="currentColor"
				stroke-width="1.7"
				class="h-3.5 w-3.5"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M3.5 5.25A2.25 2.25 0 0 1 5.75 3h8.5A2.25 2.25 0 0 1 16.5 5.25v6.5A2.25 2.25 0 0 1 14.25 14H8.6l-3.45 2.75A.5.5 0 0 1 4.35 16.36V14h-.1A2.25 2.25 0 0 1 3.5 11.75v-6.5Z"
				/>
				<path stroke-linecap="round" d="M7 7.5h6M7 10.25h3.75" />
			</svg>
			<span>批注</span>
		</button>
	</div>
{/if}

<!-- Floating summary button to open all annotations -->
{#if !loading && annotations.length > 0 && drawerMode === 'closed'}
	<button
		type="button"
		data-annotation-ui
		onclick={() => openReader(null)}
		class="fixed right-5 bottom-5 z-30 inline-flex cursor-pointer items-center gap-2 rounded-full border border-line bg-panel/95 px-4 py-2 text-xs font-medium text-fg shadow-md backdrop-blur transition hover:border-accent hover:text-accent"
	>
		<span class="inline-block h-2 w-2 rounded-full bg-accent"></span>
		<span>{annotations.length} 条批注</span>
	</button>
{/if}

<!-- Giscus-styled slide-over drawer for composing or reading annotations -->
{#if drawerMode !== 'closed'}
	<div
		data-annotation-ui
		class="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-label={drawerMode === 'compose' ? '添加批注' : '文章批注'}
	>
		<button
			type="button"
			aria-label="关闭批注面板"
			class="flex-1 cursor-default"
			onclick={closeDrawer}
		></button>

		<aside class="flex h-full w-full max-w-md flex-col border-l border-line bg-bg text-fg shadow-2xl">
			<header class="flex items-center justify-between border-b border-line bg-subtle px-5 py-3.5">
				<div>
					<h2 class="font-sans text-sm font-semibold">
						{#if drawerMode === 'compose'}
							添加批注
						{:else if selectedIds}
							段落批注 ({visibleAnnotations.length})
						{:else}
							全部批注 ({annotations.length})
						{/if}
					</h2>
					<p class="mt-0.5 font-mono text-[11px] text-muted">{formatDiscussionTitle(slug)}</p>
				</div>
				<div class="flex items-center gap-2">
					{#if drawerMode === 'read' && selectedIds && annotations.length > visibleAnnotations.length}
						<button
							type="button"
							onclick={() => openReader(null)}
							class="cursor-pointer rounded-md border border-line bg-panel px-2.5 py-1 text-xs text-muted hover:border-accent hover:text-accent"
						>
							全部 ({annotations.length})
						</button>
					{/if}
					<button
						type="button"
						onclick={closeDrawer}
						aria-label="关闭"
						class="cursor-pointer rounded-md p-1.5 text-muted hover:bg-panel hover:text-fg"
					>
						<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4">
							<path stroke-linecap="round" d="M5 5l10 10M15 5L5 15" />
						</svg>
					</button>
				</div>
			</header>

			<div class="flex-1 overflow-y-auto px-4 py-4">
				{#if drawerMode === 'compose' && draftSelection}
					<div class="overflow-hidden rounded-xl border border-line bg-panel">
						<div class="flex items-center justify-between border-b border-line bg-subtle px-4 py-2.5 text-xs text-muted">
							<span class="font-medium text-fg">新建批注</span>
							{#if auth.user}
								<div class="flex items-center gap-2">
									<img src={auth.user.avatarUrl} alt={auth.user.login} class="h-4 w-4 rounded-full" />
									<span class="text-fg">@{auth.user.login}</span>
									<button
										type="button"
										onclick={() => auth.logout().then(() => showToast('已退出登录'))}
										class="cursor-pointer underline underline-offset-2 hover:text-fg"
									>
										退出
									</button>
								</div>
							{/if}
						</div>

						<form onsubmit={submitAnnotation} class="flex flex-col gap-3.5 p-4">
							<blockquote class="border-l-2 border-accent bg-bg px-3 py-2 text-xs leading-relaxed text-fg">
								{draftSelection.exact}
							</blockquote>

							<textarea
								id="annotation-input"
								bind:value={draftComment}
								rows={5}
								maxlength={4000}
								placeholder="写下你的批注（支持 Markdown）…"
								class="w-full resize-y rounded-lg border border-line bg-bg px-3 py-2.5 text-sm leading-relaxed text-fg placeholder:text-muted/75 focus:border-accent focus:outline-none"
							></textarea>

							<div class="flex flex-wrap items-center justify-between gap-2 pt-1">
								<span class="text-[11px] text-muted">将附带原文高亮定位链接</span>
								{#if auth.user}
									<button
										type="submit"
										disabled={submitting || !draftComment.trim()}
										class="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
									>
										{submitting ? '正在发布…' : '发布批注'}
									</button>
								{:else if auth.oauthEnabled}
									<button
										type="button"
										onclick={() => startGitHubLogin()}
										class="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
									>
										使用 GitHub 登录
									</button>
								{:else}
									<div class="flex gap-2">
										<button
											type="button"
											onclick={() => draftSelection && copyManualMarkdown(draftSelection, draftComment)}
											class="cursor-pointer rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white"
										>
											复制 Markdown
										</button>
										<a
											href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL}
											target="_blank"
											rel="noreferrer"
											class="rounded-md border border-line bg-bg px-3 py-1.5 text-xs text-muted hover:text-fg"
										>
											去 GitHub &nearr;
										</a>
									</div>
								{/if}
							</div>
						</form>
					</div>
				{:else if drawerMode === 'read'}
					{#if visibleAnnotations.length === 0}
						<p class="py-10 text-center text-sm text-muted">
							暂无批注。选中文章中的任意文字即可添加第一条批注。
						</p>
					{:else}
						<ol class="flex flex-col gap-3.5">
							{#each visibleAnnotations as ann (ann.id)}
								<li class="overflow-hidden rounded-xl border border-line bg-panel">
									<div class="flex items-center justify-between gap-2 border-b border-line bg-subtle px-3.5 py-2 text-xs">
										<div class="flex items-center gap-2">
											<a
												href={ann.author.url}
												target="_blank"
												rel="noreferrer"
												class="inline-flex items-center gap-1.5 font-medium text-fg hover:text-accent"
											>
												<img src={ann.author.avatarUrl} alt={ann.author.login} class="h-4 w-4 rounded-full" />
												<span>{ann.author.login}</span>
											</a>
											{#if ann.author.login === site.handle}
												<span class="rounded-full border border-accent/40 bg-accent-subtle px-1.5 py-0.2 text-[10px] font-medium text-accent">
													作者
												</span>
											{/if}
										</div>
										<a href={ann.url} target="_blank" rel="noreferrer" class="text-muted hover:text-accent">
											{formatTime(ann.createdAt)} &nearr;
										</a>
									</div>

									<div class="px-3.5 py-3">
										{#if ann.quote}
											<button
												type="button"
												onclick={() => scrollToAnnotation(ann.id)}
												class="mb-2 block w-full cursor-pointer border-l-2 border-accent/70 pl-2.5 text-left text-xs leading-relaxed text-muted hover:text-fg"
											>
												{ann.quote}
											</button>
										{/if}

										<p class="whitespace-pre-wrap text-sm leading-relaxed text-fg">{ann.comment}</p>

										<div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
											<div class="flex flex-wrap items-center gap-1.5">
												{#each ann.reactions.filter((r) => r.count > 0) as r (r.content)}
													<button
														type="button"
														onclick={() => toggleReaction(ann, r.content, r.viewerHasReacted)}
														class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition"
														class:border-accent={r.viewerHasReacted}
														class:bg-accent-subtle={r.viewerHasReacted}
														class:text-accent={r.viewerHasReacted}
														class:border-line={!r.viewerHasReacted}
														class:bg-bg={!r.viewerHasReacted}
														class:text-muted={!r.viewerHasReacted}
													>
														<span>{REACTION_EMOJI[r.content]}</span>
														<span class="font-mono">{r.count}</span>
													</button>
												{/each}
												{#if auth.user}
													<button
														type="button"
														onclick={() => {
															const up = ann.reactions.find((r) => r.content === 'THUMBS_UP');
															toggleReaction(ann, 'THUMBS_UP', Boolean(up?.viewerHasReacted));
														}}
														title="点赞"
														class="inline-flex cursor-pointer items-center rounded-full border border-line bg-bg px-1.5 py-0.5 text-[11px] text-muted hover:border-accent hover:text-accent"
													>
														👍
													</button>
												{/if}
											</div>

											{#if auth.user}
												<button
													type="button"
													onclick={() => {
														replyTargetId = replyTargetId === ann.id ? null : ann.id;
														replyDraft = '';
													}}
													class="cursor-pointer text-muted hover:text-accent"
												>
													{replyTargetId === ann.id ? '取消回复' : '回复'}
												</button>
											{:else if auth.oauthEnabled}
												<button
													type="button"
													onclick={() => auth.login()}
													class="cursor-pointer text-muted hover:text-accent"
												>
													登录后回复
												</button>
											{/if}
										</div>
									</div>

									{#if ann.replies.length > 0 || replyTargetId === ann.id}
										<div class="border-t border-line bg-subtle/60 px-3.5 py-2.5">
											{#if ann.replies.length > 0}
												<ol class="flex flex-col gap-2.5">
													{#each ann.replies as rep (rep.id)}
														<li class="border-l-2 border-line pl-2.5 text-xs">
															<div class="mb-0.5 flex items-center justify-between text-muted">
																<span class="font-medium text-fg">{rep.author.login}</span>
																<span>{formatTime(rep.createdAt)}</span>
															</div>
															<p class="whitespace-pre-wrap leading-relaxed text-fg">{rep.body}</p>
														</li>
													{/each}
												</ol>
											{/if}

											{#if replyTargetId === ann.id}
												<form onsubmit={(e) => submitReply(ann.id, e)} class="mt-2.5 flex flex-col gap-2">
													<textarea
														bind:value={replyDraft}
														rows={2}
														placeholder="回复这条批注…"
														class="w-full resize-y rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
													></textarea>
													<div class="flex justify-end">
														<button
															type="submit"
															disabled={replySubmitting || !replyDraft.trim()}
															class="cursor-pointer rounded-md bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
														>
															{replySubmitting ? '发送中…' : '发送回复'}
														</button>
													</div>
												</form>
											{/if}
										</div>
									{/if}
								</li>
							{/each}
						</ol>
					{/if}

					<!-- Allow posting a 2nd/Nth annotation directly on this same passage -->
					{#if activePassageAnchor}
						<div class="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
							<div class="flex items-center justify-between border-b border-line bg-subtle px-3.5 py-2 text-xs">
								<span class="font-medium text-fg">对这段文字再写一条批注</span>
								{#if auth.user}
									<span class="text-muted">@{auth.user.login}</span>
								{/if}
							</div>
							<form onsubmit={submitFollowupAnnotation} class="flex flex-col gap-2.5 p-3.5">
								<textarea
									bind:value={inlineFollowupDraft}
									rows={3}
									maxlength={4000}
									disabled={!auth.user}
									placeholder={auth.user ? '补充一条新的批注（支持 Markdown）…' : '使用 GitHub 登录后即可对这段文字继续添加批注…'}
									class="w-full resize-y rounded-lg border border-line bg-bg px-3 py-2 text-xs leading-relaxed text-fg placeholder:text-muted/75 focus:border-accent focus:outline-none disabled:opacity-70"
								></textarea>
								<div class="flex justify-end">
									{#if auth.user}
										<button
											type="submit"
											disabled={inlineFollowupSubmitting || !inlineFollowupDraft.trim()}
											class="cursor-pointer rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
										>
											{inlineFollowupSubmitting ? '发布中…' : '发布新批注'}
										</button>
									{:else if auth.oauthEnabled}
										<button
											type="button"
											onclick={() => startGitHubLogin(activePassageAnchor, inlineFollowupDraft)}
											class="cursor-pointer rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white"
										>
											使用 GitHub 登录
										</button>
									{:else}
										<button
											type="button"
											onclick={() => copyManualMarkdown(activePassageAnchor, inlineFollowupDraft)}
											class="cursor-pointer rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white"
										>
											复制 Markdown
										</button>
									{/if}
								</div>
							</form>
						</div>
					{/if}
				{/if}
			</div>

			<footer class="flex items-center justify-between border-t border-line bg-subtle px-5 py-3 text-xs text-muted">
				<span class="truncate pr-3" title={title}>{title}</span>
				<a
					href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL}
					target="_blank"
					rel="noreferrer"
					class="shrink-0 hover:text-accent"
				>
					GitHub 讨论 &nearr;
				</a>
			</footer>
		</aside>
	</div>
{/if}

<!-- Non-blocking toast notification -->
{#if toast}
	<div
		data-annotation-ui
		role="status"
		aria-live="polite"
		class="fixed right-5 bottom-5 z-[60] max-w-xs rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg"
		class:border-line={toast.kind === 'info'}
		class:bg-panel={toast.kind === 'info'}
		class:text-fg={toast.kind === 'info'}
		class:border-red-500={toast.kind === 'error'}
		class:bg-red-950={toast.kind === 'error'}
		class:text-red-100={toast.kind === 'error'}
	>
		{toast.message}
	</div>
{/if}
