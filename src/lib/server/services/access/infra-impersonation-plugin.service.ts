import type { BetterAuthPlugin } from 'better-auth';
import { ruleRefusal } from '$lib/server/services/access/rules.service';
import { APIError, createAuthEndpoint, sessionMiddleware } from 'better-auth/api';
import { deleteSessionCookie, setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import type { ImpersonateContext } from '$lib/server/types/infra-impersonation-plugin.types';
import { abacSystemResource } from '$lib/server/services/access/abac.service';

const users = abacSystemResource<'impersonate'>('platform_user');

/** How long an impersonation session lasts before the admin has to start again. */
export const IMPERSONATION_SECONDS = 60 * 60;

/**
 * Starts the impersonation. Exported so its refusals and cookie handling can
 * be tested without a running better-auth.
 */
export async function impersonateHandler(ctx: ImpersonateContext) {
	const admin = ctx.context.session;
	if (!admin) throw new APIError('UNAUTHORIZED', { message: 'Sign in first.' });
	const nested = ruleRefusal('impersonation:nest', {
		impersonating: !!(admin.session as { impersonatedBy?: string | null }).impersonatedBy
	});
	if (nested) throw new APIError('FORBIDDEN', { message: nested.message });
	// better-auth also serves this endpoint under /api/auth, past startImpersonation.
	if (!(await users.can(admin.user.id, 'impersonate'))) {
		throw new APIError('FORBIDDEN', { message: 'You do not have permission to do this.' });
	}
	const own = ruleRefusal('impersonation:start', { self: ctx.body.userId === admin.user.id });
	if (own) throw new APIError('BAD_REQUEST', { message: own.message });

	const target = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
	if (!target) throw new APIError('NOT_FOUND', { message: 'User not found.' });

	const session = await ctx.context.internalAdapter.createSession(
		target.id,
		true,
		{
			impersonatedBy: admin.user.id,
			expiresAt: new Date(Date.now() + IMPERSONATION_SECONDS * 1000)
		},
		true
	);
	if (!session)
		throw new APIError('INTERNAL_SERVER_ERROR', { message: 'Could not start the session.' });

	const authCookies = ctx.context.authCookies;
	deleteSessionCookie(ctx);
	const dontRememberMe = await ctx.getSignedCookie(
		authCookies.dontRememberToken.name,
		ctx.context.secret
	);
	const adminCookie = ctx.context.createAuthCookie('admin_session');
	await ctx.setSignedCookie(
		adminCookie.name,
		`${admin.session.token}:${dontRememberMe || ''}`,
		ctx.context.secret,
		authCookies.sessionToken.attributes
	);
	await setSessionCookie(ctx, { session, user: target }, true);

	return ctx.json({ sessionId: session.id, userId: target.id, expiresAt: session.expiresAt });
}

/**
 * Lets someone with a system grant of `platform_user:impersonate` sign in as another user.
 *
 * It does what the admin plugin's impersonateUser does, but checks system
 * grants instead of better-auth roles, which this app does not use. The
 * session it creates carries `impersonatedBy` and the admin's own session is
 * kept in the admin plugin's `admin_session` cookie, so the admin plugin's
 * stopImpersonating restores it unchanged.
 *
 * @abac-public builds the plugin; impersonateHandler checks each request
 */
export function infraImpersonation() {
	return {
		id: 'infra-impersonation',
		endpoints: {
			infraImpersonateUser: createAuthEndpoint(
				'/infra/impersonate-user',
				{
					method: 'POST',
					body: z.object({ userId: z.string() }),
					use: [sessionMiddleware]
				},
				(ctx) => impersonateHandler(ctx)
			)
		}
	} satisfies BetterAuthPlugin;
}
