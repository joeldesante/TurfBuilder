import { describe, expect, it } from 'vitest';
import { judge, loadAbacPolicies } from './abac-policies.util';
import { AbacResource, AbacSubject } from '$lib/server/types/abac.types';

describe('judge', () => {
	const decide = (action: string, facts: Record<string, unknown>) =>
		judge(
			loadAbacPolicies(),
			new AbacSubject('u1', []),
			new AbacResource('', [], new Map(Object.entries(facts))),
			action
		);

	it('refuses with what the policy says', () => {
		expect(decide('organization:enter', { suspended: true })).toEqual({
			allowed: false,
			refusal: {
				status: 403,
				message: 'This organization has been suspended. Contact support for help.'
			}
		});
	});

	it('allows nothing no policy covers', () => {
		expect(decide('nothing:anything', {})).toEqual({ allowed: false });
	});
});
