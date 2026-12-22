import { parse as tomlParse } from 'toml';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AbacResource, AbacSubject, abacPolicyFileSchema, policiesEnvironment, type AbacPolicy } from '$lib/server/types/abac.types';

export function loadAbacPolicies(): Array<AbacPolicy> {
	const policiesPath = join(process.cwd(), 'policies.toml');
	const policiesFileContents = readFileSync(policiesPath, 'utf-8');

	// Check the policy file is valid
	const policiesConfig = abacPolicyFileSchema.parse(tomlParse(policiesFileContents));

	const policies = policiesConfig.policy.map((p): AbacPolicy => {
		return {
			name: p.name,
			effect: p.effect,
			actions: p.actions,
			condition: policiesEnvironment.parse(p.condition)
		};
	});

	return policies;
}

/**
 * Decides whether a subject may perform an action on a resource.
 *
 * @param policies Policies to evaluate, as returned by `loadAbacPolicies`.
 * @param subject The actor making the request.
 * @param resource The resource the action targets.
 * @param action The action being attempted.
 * @returns `true` if the request is allowed, `false` if it is denied or no policy matched.
 */
export function isActionAllowed(
	policies: Array<AbacPolicy>,
	subject: AbacSubject,
	resource: AbacResource,
	action: string
): boolean {

	let policyMatches: Array<"allow" | "deny"> = [];
	for (let index = 0; index < policies.length; index++) {
		const policy = policies[index];
		if (
			(policy.actions.includes("*") == false) && 
			(policy.actions.includes(action) == false)
		) { continue; }

		const policyMatched = policy.condition({
			subject,
			resource,
			action
		});

		// Note, this will only put ALLOWED or DENIED into the matches array if the policy matches...
		// This might seem obvious, but I apparently forgot this and thought I had an issue where all 
		// non-matching polices would make every action a DENY... its not the case. 
		// If the policy matches, only then does it say ALLOW or DENY... DUH... 
		// at that point if a deny is in the match list its because it's meant to be there... Trust brotha...
		if(policyMatched) { policyMatches.push(policy.effect) }
	}

	return (policyMatches.length > 0) && (policyMatches.includes('deny') === false);
}