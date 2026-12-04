import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { AnnotationUser } from '$lib/annotations/types';

export interface AuthSession {
	token: string;
	user: AnnotationUser;
}

const SESSION_COOKIE = 'me_gh_session';
const STATE_COOKIE = 'me_gh_oauth_state';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function isOAuthConfigured(): boolean {
	return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
}

function getEncryptionKey(): Buffer | null {
	const secret = env.SESSION_SECRET || env.GITHUB_CLIENT_SECRET;
	if (!secret) return null;
	return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function encryptPayload(data: unknown): string | null {
	const key = getEncryptionKey();
	if (!key) return null;
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
	const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
	const tag = cipher.getAuthTag();
	return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptPayload<T>(raw: string): T | null {
	const key = getEncryptionKey();
	if (!key) return null;
	try {
		const buf = Buffer.from(raw, 'base64url');
		if (buf.length < 29) return null;
		const iv = buf.subarray(0, 12);
		const tag = buf.subarray(12, 28);
		const ciphertext = buf.subarray(28);
		const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
		decipher.setAuthTag(tag);
		const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
		return JSON.parse(decrypted.toString('utf8')) as T;
	} catch {
		return null;
	}
}

export function readSession(cookies: Cookies): AuthSession | null {
	const raw = cookies.get(SESSION_COOKIE);
	if (!raw) return null;
	const parsed = decryptPayload<AuthSession>(raw);
	if (!parsed?.token || !parsed?.user?.login) return null;
	return parsed;
}

export function writeSession(cookies: Cookies, session: AuthSession, isSecure: boolean): void {
	const encoded = encryptPayload(session);
	if (!encoded) throw new Error('SESSION_SECRET or GITHUB_CLIENT_SECRET is not configured');
	cookies.set(SESSION_COOKIE, encoded, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isSecure,
		maxAge: MAX_AGE_SECONDS
	});
}

export function clearSession(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function sanitizeReturnTo(input: string | null): string {
	if (!input) return '/blog';
	if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\')) return '/blog';
	return input;
}

export function createOAuthState(cookies: Cookies, returnTo: string, isSecure: boolean): string {
	const state = crypto.randomBytes(20).toString('hex');
	const payload = JSON.stringify({ state, returnTo: sanitizeReturnTo(returnTo) });
	cookies.set(STATE_COOKIE, Buffer.from(payload, 'utf8').toString('base64url'), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isSecure,
		maxAge: 60 * 10
	});
	return state;
}

export function consumeOAuthState(
	cookies: Cookies,
	incomingState: string | null
): { ok: true; returnTo: string } | { ok: false } {
	const raw = cookies.get(STATE_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/' });
	if (!raw || !incomingState) return { ok: false };
	try {
		const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
			state?: string;
			returnTo?: string;
		};
		if (!parsed.state || parsed.state !== incomingState) return { ok: false };
		return { ok: true, returnTo: sanitizeReturnTo(parsed.returnTo ?? '/blog') };
	} catch {
		return { ok: false };
	}
}
