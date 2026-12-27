<script lang="ts">
	import { onMount } from 'svelte';

	// Bartosz Naskręcki 的 9 格起点（langton.abnt.it/#9）：蚂蚁在 (0, 0) 朝北，y 轴向上。
	// 从这里出发不会建高速公路，螺旋一直往外长，长到画布边缘就停。
	const SEED = [[-2, 1], [2, 7], [3, 4], [3, 14], [4, 4], [4, 7], [4, 11], [5, 5], [5, 8]];
	const W = 112;
	const H = 112;
	const START_X = 53;
	const START_Y = 57;
	const LAST = 42000;
	const PER_FRAME = 40;

	let canvas: HTMLCanvasElement;
	let step = $state(0);
	let running = $state(false);
	let start = () => {};

	onMount(() => {
		const ctx = canvas.getContext('2d')!;
		const scheme = matchMedia('(prefers-color-scheme: dark)');
		const cells = new Uint8Array(W * H);
		let x = 0, y = 0, dir = 0, raf = 0;
		let fg = '', accent = '';

		const paint = (cx: number, cy: number, color: string | null) => {
			ctx.clearRect(cx, cy, 1, 1);
			if (color) {
				ctx.fillStyle = color;
				ctx.fillRect(cx, cy, 1, 1);
			}
		};
		const readColors = () => {
			const s = getComputedStyle(canvas);
			fg = s.color;
			accent = s.getPropertyValue('--accent').trim();
		};
		const redraw = () => {
			readColors();
			for (let i = 0; i < cells.length; i++) paint(i % W, Math.floor(i / W), cells[i] ? fg : null);
			paint(x, y, accent);
		};
		// 白格右转，黑格左转，翻色，前进。走出画布返回 false。
		const advance = () => {
			const i = y * W + x;
			dir = (dir + (cells[i] ? 3 : 1)) % 4;
			cells[i] ^= 1;
			paint(x, y, cells[i] ? fg : null);
			const nx = x + [0, 1, 0, -1][dir];
			const ny = y + [-1, 0, 1, 0][dir];
			if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false;
			x = nx;
			y = ny;
			return true;
		};
		const run = (count: number) => {
			let n = step;
			const end = Math.min(LAST, n + count);
			let alive = true;
			while (n < end && alive) {
				alive = advance();
				n++;
			}
			paint(x, y, accent);
			step = n;
			return alive && n < LAST;
		};
		const frame = () => {
			running = run(PER_FRAME);
			if (running) raf = requestAnimationFrame(frame);
		};

		start = () => {
			cancelAnimationFrame(raf);
			cells.fill(0);
			for (const [sx, sy] of SEED) cells[(START_Y - sy) * W + START_X + sx] = 1;
			x = START_X;
			y = START_Y;
			dir = 0;
			step = 0;
			redraw();
			if (matchMedia('(prefers-reduced-motion: reduce)').matches) run(LAST);
			else {
				running = true;
				raf = requestAnimationFrame(frame);
			}
		};
		start();
		scheme.addEventListener('change', redraw);
		return () => {
			cancelAnimationFrame(raf);
			scheme.removeEventListener('change', redraw);
		};
	});
</script>

<figure>
	<canvas
		bind:this={canvas}
		width={W}
		height={H}
		class="block aspect-square w-full text-fg [image-rendering:pixelated]"
	>兰顿蚂蚁从 9 个黑格出发，一圈圈往外绕，不建高速公路</canvas>
	<figcaption class="mt-3 flex items-baseline justify-between gap-4 text-sm text-muted">
		<a href="https://langton.abnt.it/#9" target="_blank" rel="noopener" class="text-link">Naskręcki 的 9 格</a>
		<span class="tabular-nums">第 {step} 步</span>
		<button type="button" onclick={() => start()} class="cursor-pointer hover:text-fg {running || !step ? 'invisible' : ''}">再跑一次</button>
	</figcaption>
</figure>
