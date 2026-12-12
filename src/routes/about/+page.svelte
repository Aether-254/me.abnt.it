<script lang="ts">
	import { site, links, skills } from '$lib/site';
</script>

<svelte:head><title>关于 · {site.name}</title></svelte:head>

<section class="mx-auto max-w-3xl px-6 py-16">
	<h1 class="text-3xl font-semibold tracking-tight md:text-4xl">关于</h1>
	<div class="prose mt-8 max-w-none">
		<p>我是 {site.name}，人在上海，平时主要写 Java、Kotlin、C# 和 TypeScript。兴趣集中在三个方向：</p>
		<ul>
			<li><strong>Minecraft mod 开发</strong>：基于 Fabric 与 NeoForge，做 Create（机械动力）附属和跨版本移植（涉及 Mixin、字节码校验与 Gradle 工具链），也写一些 GLSL 着色器。</li>
			<li><strong>游戏开发</strong>：用 Unity 和 C#。目前在做 <a href="https://github.com/Aether-254/Equilibrium_pub">Equilibrium</a>，一款以真实物理与化学为基础的 2D 工厂建造游戏。</li>
			<li><strong>LLM 与基础设施</strong>：维护公益 LLM API 站 <a href="https://api.abnt.it">api.abnt.it</a>（Docker / k8s），以及付费的商业中转站 <a href="https://pro.abnt.it">Aether Pro</a>（提供 GPT 与 Claude 系列模型的 API 访问），同时在学习模型的训练与推理。</li>
		</ul>
		<p>另外也做些逆向与安全分析：Java Agent 反作弊（<a href="https://aetherac.abnt.it">AetherAC</a>）、VMProtect 样本、Windows 取证。我还运营着一个 Minecraft 无规则服务器 <a href="https://abnt.it">abnt.it</a>。</p>

		<h2>联系方式</h2>
		<ul>
			{#each links.filter((l) => !l.featured).slice(0, 3) as l}<li>{l.label}：<a href={l.href}>{l.note}</a></li>{/each}
		</ul>

		<h2>关于本站</h2>
		<p>本站使用 SvelteKit 5、Tailwind CSS 4 和 mdsvex 构建，部署在 Vercel，DNS 由 Cloudflare 托管。博客文章是仓库里的 Markdown 文件，项目列表则在构建时从 GitHub API 拉取。</p>
	</div>
	
	<h2 class="eyebrow mt-12">技术栈</h2>
	<div class="mt-4 grid gap-6 md:grid-cols-2">
		{#each skills as s}
			<div>
				<h3 class="font-sans text-sm font-semibold text-muted">{s.group}</h3>
				<ul class="mt-2 flex flex-wrap gap-2">
					{#each s.items as item}<li class="rounded-md border border-line px-2.5 py-1 font-mono text-xs">{item}</li>{/each}
				</ul>
			</div>
		{/each}
	</div>
	<h2 class="eyebrow mt-12">我的 GPG Key</h2>
<code>
-----BEGIN PGP PUBLIC KEY BLOCK-----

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
EiKrx8tEOZEMPbIys1eTC22zDGzUXek+Gg==
=mGdw
-----END PGP PUBLIC KEY BLOCK-----
</code>
</section>
