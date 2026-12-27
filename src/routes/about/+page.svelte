<script lang="ts">
	import { site } from '$lib/site';
	import key from '../../../static/aether.asc?raw';
</script>

<svelte:head><title>关于 · {site.name}</title></svelte:head>

<div class="mx-auto max-w-5xl px-6 pt-14 pb-20 md:pt-20">
	<div class="max-w-2xl leading-relaxed">
		<h1 class="text-2xl font-semibold">关于</h1>

		<h2 class="mt-10 text-lg font-semibold">联系</h2>
		<dl class="mt-4 grid grid-cols-[6rem_minmax(0,1fr)] gap-y-2">
			<dt class="text-muted">邮箱</dt>
			<dd><a href="mailto:{site.email}" class="text-link">{site.email}</a></dd>
			<dt class="text-muted">GitHub</dt>
			<dd><a href={site.github} target="_blank" rel="noopener" class="text-link">Aether-254</a></dd>
			<dt class="text-muted">LINUX DO</dt>
			<dd><a href={site.linuxdo} target="_blank" rel="noopener" class="text-link">Aether_254</a></dd>
			<dt class="text-muted">Bilibili</dt>
			<dd><a href={site.bilibili} target="_blank" rel="noopener" class="text-link">Aether_255</a></dd>
			<dt class="text-muted">所在地</dt>
			<dd>{site.location}</dd>
		</dl>

		<h2 class="mt-14 text-lg font-semibold">GPG</h2>
		<p class="mt-4 font-mono text-sm break-words">989C 2689 9D03 7CF7 4CB0 3E76 AE87 7ADA 75C9 A95E</p>
		<p class="mt-3"><a href="/aether.asc" download class="text-link">下载公钥</a></p>
		<details class="mt-3">
			<summary class="cursor-pointer text-muted hover:text-fg">展开公钥</summary>
			<pre class="mt-3 overflow-x-auto rounded-md border border-line bg-panel p-4 font-mono text-xs leading-normal">{key.trim()}</pre>
		</details>

		<h2 class="mt-14 text-lg font-semibold">本站</h2>
		<ul class="mt-4 space-y-3">
			<li>用 SvelteKit 写的，部署在 Vercel，<a href="{site.github}/me.abnt.it" target="_blank" rel="noopener" class="text-link">源码</a>公开。</li>
			<li>在文章里选中一段文字就能写批注，要登录 GitHub。评论和批注都存在仓库的 Discussions 里。</li>
			<li>订阅用 <a href="/rss.xml" class="text-link">RSS</a>。</li>
		</ul>
	</div>
</div>
