// The user endpoints that only take an id: each answers 401 signed out, 400
// for a bad id, and otherwise hands the id to its service.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
	listUserMemberships: vi.fn(async () => []),
	listUserActivity: vi.fn(async () => ({ items: [] })),
	listUserEmails: vi.fn(async () => ({ items: [] })),
	listUserAudit: vi.fn(async () => ({ items: [] })),
	sendPasswordReset: vi.fn(async () => undefined),
	sendVerificationEmail: vi.fn(async () => undefined),
	resetTwoFactor: vi.fn(async () => undefined),
	revokeSession: vi.fn(async () => undefined)
}));
const ID = '22222222-2222-4222-8222-222222222222';

const signedIn = { user: { id: 'u1' } };

const url = new URL('http://x?page=2');

const byId: [
	string,
	(e: never) => Response | Promise<Response>,
	ReturnType<typeof vi.fn>,
	unknown[],
	number
][] = [
	['GET memberships', memberships.GET, svc.listUserMemberships, ['u1', ID], 200],
	['GET activity-events', activity.GET, svc.listUserActivity, ['u1', ID, 2], 200],
	['GET email-logs', emails.GET, svc.listUserEmails, ['u1', ID, 2], 200],
	['GET audit-events', auditEvents.GET, svc.listUserAudit, ['u1', ID, 2], 200],
	['POST password-resets', resets.POST, svc.sendPasswordReset, ['u1', ID], 202],
	['POST verification-emails', verifications.POST, svc.sendVerificationEmail, ['u1', ID], 202],
	['DELETE two-factor', twoFactor.DELETE, svc.resetTwoFactor, ['u1', ID], 204]
];
vi.mock('$lib/server/services/platform/platform-users.service', () => svc);

import * as memberships from './memberships/+server';
import * as activity from './activity-events/+server';
import * as emails from './email-logs/+server';
import * as auditEvents from './audit-events/+server';
import * as resets from './password-resets/+server';
import * as verifications from './verification-emails/+server';
import * as twoFactor from './two-factor/+server';
import * as session from '../../sessions/[session_id]/+server';

function call(
	handler: (e: never) => Response | Promise<Response>,
	params: Record<string, string>,
	locals: unknown = signedIn,
	body?: unknown
) {
	return handler({
		params,
		locals,
		url,
		request: new Request('http://x', {
			method: 'POST',
			body: body === undefined ? undefined : JSON.stringify(body)
		})
	} as never);
}

beforeEach(() => vi.clearAllMocks());

describe.each(byId)('%s', (_name, handler, service, args, status) => {
	it('answers 401 when signed out', async () => {
		await expect(call(handler, { user_id: ID }, {})).rejects.toMatchObject({ status: 401 });
	});

	it('answers 400 for a malformed id', async () => {
		await expect(call(handler, { user_id: 'x' })).rejects.toMatchObject({ status: 400 });
		expect(service).not.toHaveBeenCalled();
	});

	it('calls its service', async () => {
		const res = await call(handler, { user_id: ID });
		expect(service).toHaveBeenCalledWith(...args);
		expect(res.status).toBe(status);
	});
});

describe('DELETE /api/v1/sessions/[session_id]', () => {
	it('ends the session', async () => {
		const res = await call(session.DELETE, { session_id: ID });
		expect(svc.revokeSession).toHaveBeenCalledWith('u1', ID);
		expect(res.status).toBe(204);
	});

	it('answers 400 for a malformed id', async () => {
		await expect(call(session.DELETE, { session_id: 'x' })).rejects.toMatchObject({ status: 400 });
	});
});
