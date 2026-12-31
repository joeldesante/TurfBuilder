// @abac-public-file the check itself, for rules that rest on facts rather than grants
import { error } from '@sveltejs/kit';
import { judge, loadAbacPolicies } from '$lib/server/utils/abac-policies.util';
import { AbacResource, AbacSubject, type Refusal } from '$lib/server/types/abac.types';

/** Read once when the module loads, so a broken policies.toml fails at startup. */
const POLICIES = loadAbacPolicies();

/**
 * What policies.toml says against `action` given `facts`, or null when it is
 * allowed. For rules about the state of something (a suspended organization, a
 * closed turf) that hold whatever anyone is granted, so no grants are read.
 * Server specs run the real policies through this.
 */
export function ruleRefusal(action: string, facts: Record<string, unknown>): Refusal | null {
	const resource = new AbacResource('', [], new Map(Object.entries(facts)));
	const { allowed, refusal } = judge(POLICIES, new AbacSubject('', []), resource, action);
	if (allowed) return null;
	return refusal ?? { status: 403, message: 'You do not have permission to do this' };
}

/**
 * Throws unless the rule allows `action`. `message` replaces the policy's when
 * the person should hear specifics only the caller has, such as names.
 */
export function requireRule(
	action: string,
	facts: Record<string, unknown>,
	message?: string
): void {
	const refusal = ruleRefusal(action, facts);
	if (refusal) throw error(refusal.status, message ?? refusal.message);
}
