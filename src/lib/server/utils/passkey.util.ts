import { passkey } from '@better-auth/passkey';

type PasskeyPlugin = ReturnType<typeof passkey>;
type PasskeyOptions = NonNullable<Parameters<typeof passkey>[0]>;

/** The part of the request an endpoint needs to find out which host it was called on. */
interface HostContext {
	request?: Request;
	headers?: Headers;
}

/** The host (with port) the visitor reached the site on, as better-auth reads it. */
function requestHost(ctx: HostContext): string | null {
	const headers = ctx.headers ?? ctx.request?.headers;
	const forwarded = headers?.get('x-forwarded-host')?.split(',')[0]?.trim();
	const host = forwarded || headers?.get('host');
	if (host) return host;
	return ctx.request ? new URL(ctx.request.url).host : null;
}

/**
 * The passkey plugin for the site's base URLs. A passkey belongs to the host it was created on, so
 * each base URL gets its own relying party: a visitor on `www.example.com` needs a separate passkey
 * from one on `example.com`. Each request uses the relying party of the host it came in on, and a
 * host that is not one of the base URLs uses the first.
 *
 * The plugin takes one fixed relying party ID, and falls back to `localhost` when the base URL
 * varies by host, so this builds one plugin per host and sends each endpoint call to the right one.
 */
export function passkeyForHosts(
	baseURLs: string[],
	options: Omit<PasskeyOptions, 'rpID' | 'origin'> = {}
): PasskeyPlugin {
	const byHost = new Map<string, PasskeyPlugin>();
	for (const baseURL of baseURLs) {
		const url = new URL(baseURL);
		if (byHost.has(url.host)) continue;
		byHost.set(url.host, passkey({ ...options, rpID: url.hostname, origin: url.origin }));
	}
	const fallback = byHost.get(new URL(baseURLs[0]).host)!;
	if (byHost.size === 1) return fallback;

	const pick = (ctx: HostContext): PasskeyPlugin => {
		const host = requestHost(ctx);
		return (host && byHost.get(host)) || fallback;
	};

	type Endpoint = ((ctx: HostContext) => unknown) & { path?: string; options?: unknown };
	const endpoints: Record<string, Endpoint> = {};
	for (const [name, endpoint] of Object.entries(
		fallback.endpoints as unknown as Record<string, Endpoint>
	)) {
		const routed: Endpoint = (ctx) =>
			(pick(ctx).endpoints as unknown as Record<string, Endpoint>)[name](ctx);
		routed.path = endpoint.path;
		routed.options = endpoint.options;
		endpoints[name] = routed;
	}
	return { ...fallback, endpoints } as unknown as PasskeyPlugin;
}
