export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel functions reject request bodies above ~4.5 MB

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)$/i;

export interface AttachOptions {
	/** Whether the viewer may upload (logged in). */
	enabled: boolean;
	/** Called with +1 when an upload starts and -1 when it finishes (success or failure). */
	onBusy: (delta: 1 | -1) => void;
	onError: (message: string) => void;
}

interface UploadResult {
	url: string;
	name: string;
	isImage: boolean;
}

async function uploadFile(file: File): Promise<UploadResult> {
	if (file.size === 0) throw new Error(`${file.name || '文件'} 是空文件`);
	if (file.size > MAX_UPLOAD_BYTES) {
		throw new Error(`${file.name || '文件'} 超过 ${MAX_UPLOAD_BYTES / 1024 / 1024} MB 上限`);
	}
	const form = new FormData();
	form.append('file', file, file.name || 'file');
	const res = await fetch('/api/uploads', { method: 'POST', body: form });
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.message ?? `上传失败（${res.status}）`);
	return data as UploadResult;
}

function cleanLabel(name: string): string {
	return name.replace(/[\[\]()<>\r\n]/g, ' ').trim() || 'file';
}

/**
 * Svelte action for a comment <textarea>: accepts drag-and-drop, clipboard paste and a
 * programmatic `attach-files` CustomEvent (for a file-picker button). Uploaded files are
 * inserted at the caret as Markdown; a placeholder is shown while uploading.
 */
export function attach(node: HTMLTextAreaElement, initial: AttachOptions) {
	let opts = initial;
	let counter = 0;

	const fire = () => node.dispatchEvent(new Event('input', { bubbles: true }));

	function insertAtCaret(text: string) {
		const start = node.selectionStart ?? node.value.length;
		const end = node.selectionEnd ?? start;
		const needsLead = start > 0 && node.value[start - 1] !== '\n';
		node.setRangeText((needsLead ? '\n' : '') + text + '\n', start, end, 'end');
		fire();
	}

	function replaceText(from: string, to: string) {
		const i = node.value.indexOf(from);
		if (i < 0) return;
		node.setRangeText(to, i, i + from.length, 'preserve');
		fire();
	}

	async function handleFiles(files: File[]) {
		if (!files.length) return;
		if (!opts.enabled) {
			opts.onError('请先使用 GitHub 登录后再上传');
			return;
		}
		for (const file of files) {
			const label = cleanLabel(file.name);
			const image = file.type.startsWith('image/') || IMAGE_EXT.test(file.name);
			const placeholder = image
				? `![上传中 ${label} #${++counter}…]()`
				: `[上传中 ${label} #${++counter}…]()`;
			insertAtCaret(placeholder);
			opts.onBusy(1);
			try {
				const out = await uploadFile(file);
				const text = out.isImage ? `![${cleanLabel(out.name)}](${out.url})` : `[${cleanLabel(out.name)}](${out.url})`;
				replaceText(placeholder, text);
			} catch (e) {
				replaceText(placeholder + '\n', '');
				replaceText(placeholder, '');
				opts.onError(e instanceof Error ? e.message : '上传失败');
			} finally {
				opts.onBusy(-1);
			}
		}
	}

	const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

	const onDragOver = (e: DragEvent) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		node.dataset.dragging = 'true';
	};
	const onDragEnd = () => {
		delete node.dataset.dragging;
	};
	const onDrop = (e: DragEvent) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		delete node.dataset.dragging;
		void handleFiles(Array.from(e.dataTransfer?.files ?? []));
	};
	const onPaste = (e: ClipboardEvent) => {
		const files = Array.from(e.clipboardData?.files ?? []);
		// Copying spreadsheet cells etc. carries both text and a bitmap: keep the text then.
		if (!files.length || e.clipboardData?.types.includes('text/plain')) return;
		e.preventDefault();
		void handleFiles(files);
	};
	const onAttach = (e: Event) => {
		void handleFiles(Array.from((e as CustomEvent<File[]>).detail ?? []));
	};

	node.addEventListener('dragover', onDragOver);
	node.addEventListener('dragleave', onDragEnd);
	node.addEventListener('dragend', onDragEnd);
	node.addEventListener('drop', onDrop);
	node.addEventListener('paste', onPaste);
	node.addEventListener('attach-files', onAttach);

	return {
		update(next: AttachOptions) {
			opts = next;
		},
		destroy() {
			node.removeEventListener('dragover', onDragOver);
			node.removeEventListener('dragleave', onDragEnd);
			node.removeEventListener('dragend', onDragEnd);
			node.removeEventListener('drop', onDrop);
			node.removeEventListener('paste', onPaste);
			node.removeEventListener('attach-files', onAttach);
		}
	};
}
