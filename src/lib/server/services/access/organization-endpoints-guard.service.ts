import { isHttpError } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { getSetting } from '$lib/server/services/platform/system-settings.service';
import { requireRule } from '$lib/server/services/access/rules.service';
import type { RequestShape } from '$lib/server/types/organization-status-guard.types';

/**
 * Holds better-auth's organization endpoints to the app's policies. policies.toml
 * lists which may be used at all, including by server code through auth.api, so
 * one a better-auth upgrade adds stays closed until it is listed.
 *
 * @abac-public runs before better-auth's own handler; the rules it asks are the check
 */
export async function requireOrganizationEndpoint(request: RequestShape): Promise<void> {
	try {
		requireRule('auth_endpoint:use', { path: request.path });
		if (request.path === '/organization/create') {
			const allowed = (await getSetting('organizations.allow_creation')) === 'true';
			requireRule('organization:create', { creation_allowed: allowed });
		}
	} catch (e) {
		if (!isHttpError(e)) throw e;
		throw new APIError('FORBIDDEN', { message: e.body.message });
	}
}
