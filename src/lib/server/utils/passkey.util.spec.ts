import { describe, expect, it, vi } from 'vitest';

// Each fake plugin answers with the relying party it was built for.
vi.mock('@better-auth/passkey', () => ({
	passkey: vi.fn((options: { rpID: string; origin: string }) => {
		const list = Object.assign(async () => ({ rpID: options.rpID, origin: options.origin }), {
			path: '/passkey/list-user-passkeys',
			options: { method: 'GET' }
		});
		return { id: 'passkey', endpoints: { listPasskeys: list }, schema: {} };
	})
}));

import { passkeyForHosts } from '$lib/server/utils/passkey.util';

type Routed = ((ctx: unknown) => Promise<{ rpID: string; origin: string }>) & {
	path: string;
	options: unknown;
};

function listPasskeys(baseURLs: string[]): Routed {
	const plugin = passkeyForHosts(baseURLs);
	return (plugin.endpoints as unknown as Record<string, Routed>).listPasskeys;
}

const request = (host: string, headers: Record<string, string> = {}) =>
	new Request(`https://${host}/api/auth/passkey/list-user-passkeys`, {
		headers: { host, ...headers }
	});

describe('passkeyForHosts', () => {
	const urls = ['https://example.com', 'https://www.example.com'];

	it('uses the relying party of the host the request came in on', async () => {
		const endpoint = listPasskeys(urls);
		expect(await endpoint({ request: request('example.com') })).toEqual({
			rpID: 'example.com',
			origin: 'https://example.com'
		});
		expect(await endpoint({ request: request('www.example.com') })).toEqual({
			rpID: 'www.example.com',
			origin: 'https://www.example.com'
		});
	});

	it('reads the forwarded host before the host header', async () => {
		const endpoint = listPasskeys(urls);
		const ctx = { request: request('internal', { 'x-forwarded-host': 'www.example.com' }) };
		expect((await endpoint(ctx)).rpID).toBe('www.example.com');
	});

	it('takes the host from the headers a server-side call passes', async () => {
		const endpoint = listPasskeys(urls);
		const headers = new Headers({ host: 'www.example.com' });
		expect((await endpoint({ headers })).rpID).toBe('www.example.com');
	});

	it('uses the first base URL for a host that is not listed', async () => {
		const endpoint = listPasskeys(urls);
		expect((await endpoint({ request: request('evil.test') })).rpID).toBe('example.com');
		expect((await endpoint({})).rpID).toBe('example.com');
	});

	it('keeps the path and options of the endpoint', () => {
		const endpoint = listPasskeys(urls);
		expect(endpoint.path).toBe('/passkey/list-user-passkeys');
		expect(endpoint.options).toEqual({ method: 'GET' });
	});

	it('returns the plugin itself for one base URL', async () => {
		const endpoint = listPasskeys(['https://example.com']);
		expect(await endpoint({ request: request('anything.test') })).toEqual({
			rpID: 'example.com',
			origin: 'https://example.com'
		});
	});
});
