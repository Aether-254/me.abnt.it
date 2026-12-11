import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';
import { readSession } from '$lib/server/auth';

export const prerender = false;

// GitHub has no public API for the web UI's "user-attachments" uploads, so comment
// attachments are committed to an orphan branch and linked through raw.githubusercontent.com.
const OWNER = 'Aether-254';
const REPO = 'me.abnt.it';
const BRANCH = 'comment-uploads';
const MAX_BYTES = 4 * 1024 * 1024; // Vercel functions reject request bodies above ~4.5 MB

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']);
// Deliberately no svg / html / js: raw.githubusercontent.com serves them as text, but never allow active content.
const FILE_EXT = new Set(['pdf', 'txt', 'md', 'log', 'json', 'csv', 'zip', '7z', 'mp4', 'webm']);

function sniffsAsImage(ext: string, b: Buffer): boolean {
	switch (ext) {
		case 'png':
			return b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
		case 'jpg':
		case 'jpeg':
			return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
		case 'gif':
			return b.subarray(0, 4).toString('latin1') === 'GIF8';
		case 'webp':
			return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
		case 'avif':
			return b.subarray(4, 8).toString('latin1') === 'ftyp';
		default:
			return false;
	}
}

function safeName(raw: string, ext: string): string {
	const stem = raw.replace(/\.[^.]*$/, '');
	const cleaned = stem.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 48);
	return `${cleaned || 'file'}.${ext}`;
}

export const POST: RequestHandler = async ({ request, cookies }) => {
	const session = readSession(cookies);
	if (!session) error(401, '请先使用 GitHub 登录后再上传');
	if (!env.GITHUB_TOKEN) error(501, '站点未配置上传存储（缺少 GITHUB_TOKEN）');

	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		error(400, '请求格式无效');
	}
	const file = form.get('file');
	if (!(file instanceof File)) error(400, '没有收到文件');
	if (file.size === 0) error(400, '文件是空的');
	if (file.size > MAX_BYTES) error(413, `文件超过 ${MAX_BYTES / 1024 / 1024} MB 上限`);

	const ext = (file.name.split('.').pop() ?? '').toLowerCase();
	const isImage = IMAGE_EXT.has(ext);
	if (!isImage && !FILE_EXT.has(ext)) {
		error(415, `不支持 .${ext || '无扩展名'} 文件，可上传：${[...IMAGE_EXT, ...FILE_EXT].join(' / ')}`);
	}

	const buf = Buffer.from(await file.arrayBuffer());
	if (isImage && !sniffsAsImage(ext, buf)) error(415, '文件内容与图片扩展名不符');

	const name = safeName(file.name, ext);
	const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
	const path = `${session.user.login}/${hash}-${name}`;
	const encoded = path.split('/').map(encodeURIComponent).join('/');

	const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${encoded}`, {
		method: 'PUT',
		headers: {
			Authorization: `Bearer ${env.GITHUB_TOKEN}`,
			Accept: 'application/vnd.github+json',
			'Content-Type': 'application/json',
			'User-Agent': 'me.abnt.it'
		},
		body: JSON.stringify({
			message: `upload: ${session.user.login}/${name}`,
			content: buf.toString('base64'),
			branch: BRANCH
		})
	});

	// 422 = the same path already exists, i.e. the identical file was uploaded before: reuse it.
	if (!res.ok && res.status !== 422) {
		if (res.status === 404) error(502, `上传分支 ${BRANCH} 不存在，或 GITHUB_TOKEN 没有 contents 写权限`);
		if (res.status === 403 || res.status === 401) error(502, 'GITHUB_TOKEN 没有仓库 contents 写权限');
		error(502, `上传失败（GitHub ${res.status}）`);
	}

	return json(
		{
			url: `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${encoded}`,
			name,
			isImage
		},
		{ status: 201 }
	);
};
