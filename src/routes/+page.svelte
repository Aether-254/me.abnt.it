<script lang="ts">
	import { site, current, earlier, type Project } from '$lib/site';
	import { formatDate } from '$lib/blog';
	import LangtonAnt from '$lib/components/LangtonAnt.svelte';

	let { data } = $props();
</script>

{#snippet projectList(items: Project[])}
	<ul class="mt-4 space-y-3">
		{#each items as p}
			<li class="leading-relaxed">
				<a href={p.href} target="_blank" rel="noopener" class="text-link font-medium">{p.name}</a>
				<span class="ml-1.5 text-muted">{p.desc}</span>
			</li>
		{/each}
	</ul>
{/snippet}

{@html '<!-- TXT 4.abnt.it -->'}
<div class="mx-auto grid max-w-5xl gap-x-16 gap-y-14 px-6 pt-14 pb-20 md:pt-20 lg:grid-cols-[minmax(0,1fr)_21rem]">
	<div class="max-w-2xl">
		<h1 class="font-sans text-2xl font-semibold">{site.name}</h1>
		<div class="mt-4 space-y-4 text-lg leading-relaxed">
			<p>
				人在{site.location}。写 Minecraft mod，最近在弄红包站，还有一只不上高速的蚂蚁。
			</p>
			<p>
				博客目前主要用来骂软件和模型。想找我可以发<a href="mailto:{site.email}" class="text-link">邮件</a>，代码在
				<a href={site.github} target="_blank" rel="noopener" class="text-link">GitHub</a>，视频在
				<a href={site.bilibili} target="_blank" rel="noopener" class="text-link">B 站</a>。
			</p>
		</div>
	</div>

	<aside class="max-w-[21rem] lg:sticky lg:top-24 lg:row-span-2 lg:self-start">
		<LangtonAnt />
	</aside>

	<div class="max-w-2xl">
		{#if data.posts.length}
			<h2 class="font-sans text-lg font-semibold">写的</h2>
			<ul class="mt-4 space-y-6">
				{#each data.posts as p}
					<li>
						<a href="/blog/{p.slug}" class="text-link text-lg font-medium">{p.title}</a>
						<p class="mt-1 leading-relaxed text-muted">{p.summary}</p>
						<time datetime={p.date} class="mt-1 block text-sm text-muted">{formatDate(p.date)}</time>
					</li>
				{/each}
			</ul>
			<p class="mt-6"><a href="/blog" class="text-link">全部文章</a></p>
		{/if}

		<h2 class="mt-14 font-sans text-lg font-semibold">在做的</h2>
		{@render projectList(current)}

		<h2 class="mt-14 font-sans text-lg font-semibold">之前做的</h2>
		{@render projectList(earlier)}
		<p class="mt-6"><a href="/projects" class="text-link">GitHub 上的全部仓库</a></p>
	</div>
</div>
