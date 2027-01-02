import type { RequestEvent, RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { setRoleMember } from '$lib/server/services/organizations/roles.service';

async function set({ params, locals }: RequestEvent, assigned: boolean) {
	const userId = requireUser(locals);
	const roleId = parseId(params.role_id, 'role');
	await setRoleMember(userId, roleId, parseId(params.member_id, 'member'), assigned);
	return new Response(null, { status: 204 });
}

/**
 * Gives a member the role.
 *
 * @auth `role:assign`, on a role ranked below the caller's own, for a member not ranked above them, and holding everything the role grants
 * @returns 204. 400 for an invalid id, 403 without the grant, 404 for an unknown role or member
 */
export const PUT: RequestHandler = (event) => set(event, true);

/**
 * Takes the role away from a member.
 *
 * @auth `role:assign`, on a role ranked below the caller's own, for a member not ranked above them
 * @returns 204. 400 for an invalid id, 403 without the grant, 404 for an unknown role or member, 409 for the last Administrator
 */
export const DELETE: RequestHandler = (event) => set(event, false);
