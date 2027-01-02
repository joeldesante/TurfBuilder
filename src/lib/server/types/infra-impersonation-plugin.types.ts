import type { setSessionCookie } from 'better-auth/cookies';

/** The endpoint context the handler uses: better-auth's, with the body checked by the endpoint. */
export type ImpersonateContext = Parameters<typeof setSessionCookie>[0] & {
	body: { userId: string };
};
