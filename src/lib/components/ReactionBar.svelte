<script lang="ts">
	import type { ReactionContent, ReactionGroup } from '$lib/annotations/types';

	let {
		reactions = [],
		onToggle,
		compact = false
	}: {
		reactions: ReactionGroup[];
		onToggle: (content: ReactionContent, currentlyActive: boolean) => void;
		compact?: boolean;
	} = $props();

	const REACTIONS_META: { content: ReactionContent; emoji: string; label: string }[] = [
		{ content: 'THUMBS_UP', emoji: '👍', label: '+1' },
		{ content: 'THUMBS_DOWN', emoji: '👎', label: '-1' },
		{ content: 'LAUGH', emoji: '😄', label: '大笑' },
		{ content: 'HOORAY', emoji: '🎉', label: '庆祝' },
		{ content: 'CONFUSED', emoji: '😕', label: '困惑' },
		{ content: 'HEART', emoji: '❤️', label: '喜欢' },
		{ content: 'ROCKET', emoji: '🚀', label: '火箭' },
		{ content: 'EYES', emoji: '👀', label: '围观' }
	];

	const emojiMap: Record<ReactionContent, string> = {
		THUMBS_UP: '👍',
		THUMBS_DOWN: '👎',
		LAUGH: '😄',
		HOORAY: '🎉',
		CONFUSED: '😕',
		HEART: '❤️',
		ROCKET: '🚀',
		EYES: '👀'
	};

	let open = $state(false);
	let wrapper: HTMLDivElement | undefined;

	const activeReactions = $derived(reactions.filter((r) => r.count > 0));

	function hasReacted(content: ReactionContent): boolean {
		return Boolean(reactions.find((r) => r.content === content)?.viewerHasReacted);
	}

	function handleWindowPointerDown(event: PointerEvent) {
		if (!open) return;
		if (wrapper && !wrapper.contains(event.target as Node)) {
			open = false;
		}
	}

	function handleWindowKeyDown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			open = false;
		}
	}
</script>

<svelte:window onpointerdown={handleWindowPointerDown} onkeydown={handleWindowKeyDown} />

<div bind:this={wrapper} class="flex flex-wrap items-center gap-1.5">
	<div class="relative">
		<button
			type="button"
			onclick={() => (open = !open)}
			aria-label="添加表情回应"
			aria-expanded={open}
			class="inline-flex cursor-pointer items-center justify-center rounded-full border border-line bg-bg text-muted transition hover:border-muted hover:text-fg {compact
				? 'h-6 w-6'
				: 'h-7 w-7'}"
		>
			<svg
				aria-hidden="true"
				viewBox="0 0 16 16"
				fill="currentColor"
				class={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'}
			>
				<path
					d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm3.82 1.636a.75.75 0 0 1 1.038.175l.007.009c.103.118.22.222.35.31.264.178.683.37 1.285.37.602 0 1.02-.192 1.285-.371.13-.088.247-.192.35-.31l.007-.008a.75.75 0 0 1 1.222.87l-.022-.015c.02.013.021.015.021.015v.001l-.001.002-.002.003-.005.007-.014.019a2.066 2.066 0 0 1-.184.213c-.16.166-.338.316-.53.445-.63.418-1.37.638-2.127.629-.946 0-1.652-.308-2.126-.63a3.331 3.331 0 0 1-.715-.657l-.014-.02-.005-.006-.002-.003v-.002h-.001l.613-.432-.614.43a.75.75 0 0 1 .183-1.044ZM12 7a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM5 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"
				/>
			</svg>
		</button>

		{#if open}
			<div
				role="menu"
				class="absolute bottom-full left-0 z-30 mb-1.5 flex items-center gap-0.5 rounded-full border border-line bg-panel px-1.5 py-1 shadow-lg"
			>
				{#each REACTIONS_META as item (item.content)}
					{@const reacted = hasReacted(item.content)}
					<button
						type="button"
						role="menuitem"
						title={item.label}
						onclick={() => {
							open = false;
							onToggle(item.content, reacted);
						}}
						class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm transition hover:bg-subtle"
						class:bg-accent-subtle={reacted}
						class:ring-1={reacted}
						class:ring-accent={reacted}
					>
						{item.emoji}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	{#each activeReactions as r (r.content)}
		<button
			type="button"
			onclick={() => onToggle(r.content, r.viewerHasReacted)}
			class="inline-flex cursor-pointer items-center gap-1 rounded-full border transition {compact
				? 'px-2 py-0.5 text-[11px]'
				: 'px-2.5 py-0.5 text-xs'}"
			class:border-accent={r.viewerHasReacted}
			class:bg-accent-subtle={r.viewerHasReacted}
			class:text-accent={r.viewerHasReacted}
			class:border-line={!r.viewerHasReacted}
			class:bg-bg={!r.viewerHasReacted}
			class:text-muted={!r.viewerHasReacted}
		>
			<span>{emojiMap[r.content]}</span>
			<span class="font-mono">{r.count}</span>
		</button>
	{/each}
</div>
