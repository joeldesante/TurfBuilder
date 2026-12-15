import { parse as tomlParse } from 'toml';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AbacResource, AbacSubject, policiesEnvironment, type AbacPolicy } from '$lib/server/types/abac';

export function loadAbacPolicies(): Array<AbacPolicy> {
	const policiesPath = join(process.cwd(), 'policies.toml');
	const policiesFileContents = readFileSync(policiesPath, 'utf-8');
	const policiesConfig: { policy: Array<AbacPolicy<string>> } = tomlParse(policiesFileContents);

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

export function evaluateRequestAgainstPolices(
	policies: Array<AbacPolicy>,
	subject: AbacSubject, // will be the subject
	resource: AbacResource,
	action: string
): boolean {

	let policyMatches: Array<"allow" | "deny"> = [];
	for (let index = 0; index < policies.length; index++) {
		const policy = policies[index];
		const policyMatched = policy.condition({

		});
		if(policyMatched) { policyMatches.push(policy.effect) }
	}

	return (policyMatches.length > 0) && (policyMatches.includes('deny') === false);
}