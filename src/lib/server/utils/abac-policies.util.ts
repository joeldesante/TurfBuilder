import { parse as tomlParse } from 'toml';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
	abacPolicyFileSchema,
	policiesEnvironment,
	type AbacJudgement,
	type AbacPolicy,
	type AbacResource,
	type AbacSubject
} from '$lib/server/types/abac.types';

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
			condition: policiesEnvironment.parse(p.condition),
			message: p.message,
			status: p.status
		};
	});

	return policies;
}

/**
 * Runs every policy that covers the action. Any matching deny wins; otherwise
 * at least one matching allow is required. A refusal carries a policy's message
 * only when an allow matched and every deny that did has something to say, so
 * someone who may not be there at all is told nothing more.
 */
export function judge(
	policies: Array<AbacPolicy>,
	subject: AbacSubject,
	resource: AbacResource,
	action: string
): AbacJudgement {
	const matched = policies.filter(
		(policy) =>
			(policy.actions.includes('*') || policy.actions.includes(action)) &&
			policy.condition({ subject, resource, action })
	);
	const allows = matched.some((policy) => policy.effect === 'allow');
	const denies = matched.filter((policy) => policy.effect === 'deny');
	if (allows && !denies.length) return { allowed: true };

	const [first] = denies;
	if (!allows || !first || !denies.every((policy) => policy.message)) return { allowed: false };
	return { allowed: false, refusal: { status: first.status ?? 403, message: first.message! } };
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
	return judge(policies, subject, resource, action).allowed;
}
