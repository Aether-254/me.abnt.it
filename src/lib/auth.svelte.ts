import type { AnnotationUser } from '$lib/annotations/types';

class AuthStore {
	loaded = $state(false);
	oauthEnabled = $state(false);
	user = $state<AnnotationUser | null>(null);
	private inflight: Promise<void> | null = null;

	async load(force = false): Promise<void> {
		if (this.loaded && !force) return;
		if (this.inflight && !force) return this.inflight;
		this.inflight = fetch('/api/auth/me')
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (data) {
					this.oauthEnabled = Boolean(data.oauthEnabled);
					this.user = data.user ?? null;
				}
				this.loaded = true;
			})
			.catch(() => {
				this.loaded = true;
			})
			.finally(() => {
				this.inflight = null;
			});
		return this.inflight;
	}

	login(returnTo?: string): void {
		const target = returnTo ?? window.location.pathname + window.location.search + window.location.hash;
		window.location.href = `/api/auth/github?returnTo=${encodeURIComponent(target)}`;
	}

	async logout(): Promise<void> {
		await fetch('/api/auth/logout', { method: 'POST' });
		this.user = null;
	}
}

export const auth = new AuthStore();
