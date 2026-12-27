export const site = {
	name: 'Aether_254',
	handle: 'Aether-254',
	url: 'https://me.abnt.it',
	title: 'Aether_254',
	description: 'Aether_254 的主页和博客。写 Minecraft mod、红包站和 Lean 证明，也写文章骂软件。',
	location: '上海',
	email: '484029294@qq.com',
	github: 'https://github.com/Aether-254',
	bilibili: 'https://space.bilibili.com/650545272'
};

export const links: { label: string; href: string; note: string; featured?: boolean }[] = [
	{ label: 'GitHub', href: site.github, note: '@Aether-254' },
	{ label: 'Bilibili', href: site.bilibili, note: 'Aether_255' },
	{ label: '邮箱', href: `mailto:${site.email}`, note: site.email },
];

export const skills: { group: string; items: string[] }[] = [
	{ group: '编程语言', items: ['C', 'C++', 'C#', 'Java', 'Kotlin', 'Python', 'TypeScript', 'JavaScript', 'GLSL'] },
	{ group: '前端', items: ['Svelte', 'React', 'Vue', 'Next.js', 'Tailwind CSS', 'Electron'] },
	{ group: '运行与构建', items: ['Node.js', 'Gradle', 'Docker', 'Kubernetes', 'Git'] },
	{ group: '游戏', items: ['Unity', 'Minecraft Fabric / NeoForge', 'Mixin'] }
];

export interface Project {
	name: string;
	href: string;
	desc: string;
}

export const current: Project[] = [
	{
		name: 'Drip',
		href: 'https://drip.abnt.it',
		desc: '又一个红包站。站里的单位是 💧，能提回 LDC。'
	},
	{
		name: '不建高速公路的兰顿蚂蚁',
		href: 'https://langton.abnt.it',
		desc: '三十多年没人找到的反例，12 月 16 日被 Gundersen 找到了。这里收着大家后来找到的起点和证明。'
	},
	{
		name: 'langtonsant',
		href: 'https://github.com/Aether-254/langtonsant',
		desc: '我自己那份蚂蚁的 Lean 4 证明：单个黑格、高速公路的周期、螺旋的轮廓。'
	},
	{
		name: 'hb-cli',
		href: 'https://github.com/Aetherfield/hb-cli',
		desc: '在终端里看红包、抢红包，Go 写的。'
	},
	{
		name: 'Equilibrium',
		href: 'https://github.com/Aether-254/Equilibrium_pub',
		desc: '2D 工厂游戏。原先用 Unity，已经弃了，正在换引擎。'
	}
];

export const earlier: Project[] = [
	{
		name: 'HB Relay',
		href: 'https://hbp.abnt.it',
		desc: '让 New API 这类站不写代码就能接 lafish 红包站的三方积分。'
	},
	{
		name: 'Create 附属',
		href: 'https://github.com/Aether-254?tab=repositories&q=create-',
		desc: '十几个机械动力附属：仓库互联、正则过滤、递归打包、应力历史。'
	},
	{
		name: 'Selective-XRay',
		href: 'https://github.com/Aether-254/Selective-XRay',
		desc: '能自己挑方块的 X-ray，Fabric、Quilt、NeoForge 都能用。'
	},
	{
		name: 'LeavesHack',
		href: 'https://github.com/Aether-254/LeavesHack_1.21.11',
		desc: '无政府服用的客户端，1.21.11。'
	},
	{
		name: 'LECIA.Enhanced',
		href: 'https://github.com/Aether-254/LECIA.Enhanced',
		desc: '把 ClassIsland 的课表推到 ESP32 上，走串口或 UDP。'
	},
	{
		name: 'ask-jev',
		href: 'https://github.com/Aether-254/ask-jev',
		desc: 'TypeSafe Jev 的 Codex / Claude 插件。'
	}
];
