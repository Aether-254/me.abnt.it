<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/auth.svelte';
	import { site } from '$lib/site';
	import type {
		CommentsResponse,
		DiscussionComment,
		ReactionContent,
		ReactionGroup
	} from '$lib/annotations/types';

	let { slug }: { slug: string } = $props();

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

	let loading = $state(true);
	let errorMsg = $state<string | null>(null);
	let discussionId = $state<string | null>(null);
	let discussionUrl = $state<string | null>(null);
	let reactions = $state<ReactionGroup[]>([]);
	let comments = $state<DiscussionComment[]>([]);

	let draftBody = $state('');
	let submitting = $state(false);
	let replyTargetId = $state<string | null>(null);
	let replyDraft = $state('');
	let replySubmitting = $state(false);
	let showReactionPicker = $state(false);

	let toast = $state<{ message: string; kind: 'info' | 'error' } | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	const totalCount = $derived(
		comments.reduce((acc, c) => acc + 1 + c.replies.length, 0)
	);

	function showToast(message: string, kind: 'info' | 'error' = 'info') {
		clearTimeout(toastTimer);
		toast = { message, kind };
		toastTimer = setTimeout(() => {
			toast = null;
		}, 3000);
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

	async function loadComments() {
		loading = true;
		errorMsg = null;
		try {
			const res = await fetch(`/api/comments/${encodeURIComponent(slug)}`);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message ?? '评论加载失败');
			}
			const data = (await res.json()) as CommentsResponse;
			discussionId = data.discussionId;
			discussionUrl = data.discussionUrl;
			reactions = data.reactions ?? [];
			comments = data.comments ?? [];
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : '评论暂时无法加载';
		} finally {
			loading = false;
		}
	}

	async function submitComment(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		const body = draftBody.trim();
		if (!body) {
			showToast('请输入评论内容', 'error');
			return;
		}
		submitting = true;
		try {
			const res = await fetch(`/api/comments/${encodeURIComponent(slug)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ body })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				showToast(data.message ?? '发送评论失败', 'error');
				return;
			}
			if (data.discussionId) discussionId = data.discussionId;
			if (data.discussionUrl) discussionUrl = data.discussionUrl;
			if (data.comment) {
				comments = [...comments, data.comment as DiscussionComment];
				draftBody = '';
				showToast('评论已发布');
			}
		} catch {
			showToast('网络异常，评论发布失败', 'error');
		} finally {
			submitting = false;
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
			const res = await fetch(`/api/comments/${encodeURIComponent(slug)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ body, replyToId: parentId })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				showToast(data.message ?? '发送回复失败', 'error');
				return;
			}
			if (data.reply) {
				comments = comments.map((c) =>
					c.id === parentId ? { ...c, replies: [...c.replies, data.reply] } : c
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

	async function toggleReaction(
		subjectId: string,
		content: ReactionContent,
		currentlyActive: boolean,
		target: 'discussion' | string
	) {
		if (!auth.user) {
			if (auth.oauthEnabled) auth.login();
			else showToast('请先登录 GitHub 后再回应', 'error');
			return;
		}

		const nextActive = !currentlyActive;
		const patchList = (list: ReactionGroup[]) =>
			list.map((g) =>
				g.content === content
					? {
							...g,
							viewerHasReacted: nextActive,
							count: Math.max(0, g.count + (nextActive ? 1 : -1))
						}
					: g
			);

		if (target === 'discussion') {
			reactions = patchList(reactions);
		} else {
			comments = comments.map((c) =>
				c.id === target ? { ...c, reactions: patchList(c.reactions) } : c
			);
		}

		try {
			const res = await fetch('/api/reactions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ subjectId, content, active: nextActive })
			});
			if (!res.ok) throw new Error('failed');
		} catch {
			// Revert optimistic update
			if (target === 'discussion') {
				reactions = reactions.map((g) =>
					g.content === content
						? { ...g, viewerHasReacted: currentlyActive, count: Math.max(0, g.count + (currentlyActive ? 1 : -1)) }
						: g
				);
			} else {
				comments = comments.map((c) =>
					c.id === target
						? {
								...c,
								reactions: c.reactions.map((g) =>
									g.content === content
										? { ...g, viewerHasReacted: currentlyActive, count: Math.max(0, g.count + (currentlyActive ? 1 : -1)) }
										: g
								)
							}
						: c
				);
			}
			showToast('更新回应失败', 'error');
		}
	}

	onMount(() => {
		Promise.all([auth.load(), loadComments()]);
		return () => clearTimeout(toastTimer);
	});
</script>

<section aria-labelledby="comments-title" class="mx-auto max-w-3xl px-6 pb-16">
	<div class="mb-6 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-10">
		<div>
			<p class="eyebrow mb-2">读到这里，聊两句</p>
			<h2 id="comments-title" class="text-2xl font-semibold">
				评论{#if !loading && totalCount > 0}<span class="ml-2 font-sans text-sm font-normal text-muted">({totalCount})</span>{/if}
			</h2>
		</div>
		<a
			href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL}
			target="_blank"
			rel="noreferrer"
			class="text-sm text-muted hover:text-accent"
		>
			在 GitHub 查看讨论 &nearr;
		</a>
	</div>

	<!-- Discussion Reactions Bar (Giscus style) -->
	{#if discussionId}
		<div class="mb-5 flex flex-wrap items-center gap-2">
			<div class="relative">
				<button
					type="button"
					onclick={() => (showReactionPicker = !showReactionPicker)}
					aria-label="添加回应"
					class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-panel px-2.5 py-1 text-xs text-muted transition hover:border-muted hover:text-fg"
				>
					<span>☺</span>
					<span>+</span>
				</button>
				{#if showReactionPicker}
					<div class="absolute top-full left-0 z-20 mt-1.5 flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-1 shadow-lg">
						{#each reactions as r (r.content)}
							<button
								type="button"
								onclick={() => {
									showReactionPicker = false;
									if (discussionId) toggleReaction(discussionId, r.content, r.viewerHasReacted, 'discussion');
								}}
								class="cursor-pointer rounded-full px-1.5 py-0.5 text-sm transition hover:bg-subtle"
								class:bg-accent-subtle={r.viewerHasReacted}
							>
								{REACTION_EMOJI[r.content]}
							</button>
						{/each}
					</div>
				{/if}
			</div>

			{#each reactions.filter((r) => r.count > 0) as r (r.content)}
				<button
					type="button"
					onclick={() => {
						if (discussionId) toggleReaction(discussionId, r.content, r.viewerHasReacted, 'discussion');
					}}
					class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition"
					class:border-accent={r.viewerHasReacted}
					class:bg-accent-subtle={r.viewerHasReacted}
					class:text-accent={r.viewerHasReacted}
					class:border-line={!r.viewerHasReacted}
					class:bg-panel={!r.viewerHasReacted}
					class:text-muted={!r.viewerHasReacted}
				>
					<span>{REACTION_EMOJI[r.content]}</span>
					<span class="font-mono">{r.count}</span>
				</button>
			{/each}
		</div>
	{/if}

	<!-- Giscus-style Top Composer Box -->
	<div class="mb-6 overflow-hidden rounded-xl border border-line bg-panel">
		<div class="flex items-center justify-between border-b border-line bg-subtle px-4 py-2.5 text-xs text-muted">
			<span class="font-medium text-fg">发表评论</span>
			{#if auth.user}
				<div class="flex items-center gap-2">
					<img src={auth.user.avatarUrl} alt={auth.user.login} class="h-4 w-4 rounded-full" />
					<span class="text-fg">@{auth.user.login}</span>
					<button
						type="button"
						onclick={() => auth.logout().then(() => showToast('已退出登录'))}
						class="cursor-pointer text-muted underline underline-offset-2 hover:text-fg"
					>
						退出
					</button>
				</div>
			{:else}
				<span>与批注共用 GitHub 登录态</span>
			{/if}
		</div>

		<form onsubmit={submitComment} class="p-3.5">
			<textarea
				bind:value={draftBody}
				rows={3}
				maxlength={8000}
				disabled={!auth.user}
				placeholder={auth.user ? '支持 Markdown，评论将公开保存在 GitHub Discussions 中…' : '使用 GitHub 登录后即可发表评论或回应…'}
				class="w-full resize-y rounded-lg border border-line bg-bg px-3.5 py-2.5 text-sm leading-relaxed text-fg placeholder:text-muted/75 focus:border-accent focus:outline-none disabled:opacity-70"
			></textarea>

			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				<span class="text-xs text-muted">支持 Markdown 语法</span>
				{#if auth.user}
					<button
						type="submit"
						disabled={submitting || !draftBody.trim()}
						class="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
					>
						{submitting ? '正在发送…' : '评论'}
					</button>
				{:else if auth.oauthEnabled}
					<button
						type="button"
						onclick={() => auth.login()}
						class="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
					>
						使用 GitHub 登录
					</button>
				{:else}
					<a
						href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL}
						target="_blank"
						rel="noreferrer"
						class="rounded-md border border-line bg-bg px-3.5 py-1.5 text-xs text-fg hover:border-accent hover:text-accent"
					>
						前往 GitHub 留言 &nearr;
					</a>
				{/if}
			</div>
		</form>
	</div>

	<!-- Comments List -->
	{#if loading}
		<p role="status" class="text-sm text-muted">正在加载评论…</p>
	{:else if errorMsg}
		<p role="status" class="rounded-xl border border-line bg-panel p-4 text-sm leading-relaxed text-muted">
			{errorMsg}，可以稍后刷新页面，或<a href={discussionUrl ?? FALLBACK_DISCUSSIONS_URL} target="_blank" rel="noreferrer" class="text-accent underline underline-offset-4">直接前往 GitHub 讨论区</a>。
		</p>
	{:else if comments.length === 0}
		<p class="py-4 text-sm text-muted">还没有评论，来写下第一条吧。</p>
	{:else}
		<ol class="flex flex-col gap-4">
			{#each comments as c (c.id)}
				<li class="overflow-hidden rounded-xl border border-line bg-panel">
					<!-- Giscus-style card header -->
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle px-4 py-2.5 text-xs">
						<div class="flex items-center gap-2">
							<a
								href={c.author.url}
								target="_blank"
								rel="noreferrer"
								class="inline-flex items-center gap-2 font-medium text-fg hover:text-accent"
							>
								<img src={c.author.avatarUrl} alt={c.author.login} class="h-5 w-5 rounded-full" />
								<span>{c.author.login}</span>
							</a>
							{#if c.author.login === site.handle}
								<span class="rounded-full border border-accent/40 bg-accent-subtle px-2 py-0.5 text-[11px] font-medium text-accent">
									作者
								</span>
							{/if}
							<a href={c.url} target="_blank" rel="noreferrer" class="text-muted hover:text-accent">
								{formatTime(c.createdAt)}
							</a>
						</div>
						<a href={c.url} target="_blank" rel="noreferrer" class="text-muted hover:text-accent">
							GitHub &nearr;
						</a>
					</div>

					<!-- Comment Body -->
					<div class="px-4 py-3.5">
						{#if c.bodyHTML}
							<div class="gsc-markdown text-sm leading-relaxed text-fg">{@html c.bodyHTML}</div>
						{:else}
							<p class="whitespace-pre-wrap text-sm leading-relaxed text-fg">{c.body}</p>
						{/if}

						<!-- Reactions & Reply action -->
						<div class="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
							<div class="flex flex-wrap items-center gap-1.5">
								{#each c.reactions.filter((r) => r.count > 0) as r (r.content)}
									<button
										type="button"
										onclick={() => toggleReaction(c.id, r.content, r.viewerHasReacted, c.id)}
										class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition"
										class:border-accent={r.viewerHasReacted}
										class:bg-accent-subtle={r.viewerHasReacted}
										class:text-accent={r.viewerHasReacted}
										class:border-line={!r.viewerHasReacted}
										class:bg-bg={!r.viewerHasReacted}
										class:text-muted={!r.viewerHasReacted}
									>
										<span>{REACTION_EMOJI[r.content]}</span>
										<span class="font-mono text-[11px]">{r.count}</span>
									</button>
								{/each}
								{#if auth.user}
									<button
										type="button"
										onclick={() => {
											const up = c.reactions.find((r) => r.content === 'THUMBS_UP');
											toggleReaction(c.id, 'THUMBS_UP', Boolean(up?.viewerHasReacted), c.id);
										}}
										title="点赞"
										class="inline-flex cursor-pointer items-center rounded-full border border-line bg-bg px-2 py-0.5 text-xs text-muted transition hover:border-accent hover:text-accent"
									>
										👍
									</button>
								{/if}
							</div>

							{#if auth.user}
								<button
									type="button"
									onclick={() => {
										replyTargetId = replyTargetId === c.id ? null : c.id;
										replyDraft = '';
									}}
									class="cursor-pointer text-xs text-muted hover:text-accent"
								>
									{replyTargetId === c.id ? '取消回复' : '回复'}
								</button>
							{:else if auth.oauthEnabled}
								<button
									type="button"
									onclick={() => auth.login()}
									class="cursor-pointer text-xs text-muted hover:text-accent"
								>
									登录后回复
								</button>
							{/if}
						</div>
					</div>

					<!-- Threaded Replies (Giscus style) -->
					{#if c.replies.length > 0 || replyTargetId === c.id}
						<div class="border-t border-line bg-subtle/60 px-4 py-3">
							{#if c.replies.length > 0}
								<ol class="flex flex-col gap-3">
									{#each c.replies as rep (rep.id)}
										<li class="border-l-2 border-line pl-3">
											<div class="mb-1 flex items-center gap-2 text-xs">
												<a
													href={rep.author.url}
													target="_blank"
													rel="noreferrer"
													class="inline-flex items-center gap-1.5 font-medium text-fg hover:text-accent"
												>
													<img src={rep.author.avatarUrl} alt={rep.author.login} class="h-4 w-4 rounded-full" />
													<span>{rep.author.login}</span>
												</a>
												{#if rep.author.login === site.handle}
													<span class="rounded-full border border-accent/40 bg-accent-subtle px-1.5 py-0.2 text-[10px] font-medium text-accent">
														作者
													</span>
												{/if}
												<a href={rep.url} target="_blank" rel="noreferrer" class="text-muted hover:text-accent">
													{formatTime(rep.createdAt)}
												</a>
											</div>
											{#if rep.bodyHTML}
												<div class="gsc-markdown text-xs leading-relaxed text-fg">{@html rep.bodyHTML}</div>
											{:else}
												<p class="whitespace-pre-wrap text-xs leading-relaxed text-fg">{rep.body}</p>
											{/if}
										</li>
									{/each}
								</ol>
							{/if}

							{#if replyTargetId === c.id}
								<form onsubmit={(e) => submitReply(c.id, e)} class="mt-3 flex flex-col gap-2">
									<textarea
										bind:value={replyDraft}
										rows={2}
										placeholder="写下回复（支持 Markdown）…"
										class="w-full resize-y rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
									></textarea>
									<div class="flex justify-end gap-2">
										<button
											type="button"
											onclick={() => (replyTargetId = null)}
											class="cursor-pointer rounded-md border border-line bg-panel px-3 py-1 text-xs text-muted hover:text-fg"
										>
											取消
										</button>
										<button
											type="submit"
											disabled={replySubmitting || !replyDraft.trim()}
											class="cursor-pointer rounded-md bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
										>
											{replySubmitting ? '发送中…' : '回复'}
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

	{#if toast}
		<div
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
</section>
