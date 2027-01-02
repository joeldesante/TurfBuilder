import { describe, it, expect, vi, beforeEach } from 'vitest';

const TYPES = [
	'platform_metric',
	'platform_organization',
	'platform_user',
	'audit_log',
	'system_setting',
	'email_template',
	'email_log',
	'system_health'
];

const hrefs = async () =>
	(await getInfraMenu('u1'))?.groups.flatMap((g) => g.links.map((l) => l.href));

vi.mock('$lib/server/services/platform/system-settings.service', () => ({
	getExternalLinks: vi.fn(async () => [])
}));

import { abacSystemHandle } from '$lib/server/testing/abac.mock';
import { getInfraMenu } from '$lib/server/services/platform/infra-menu.service';

function allow(...types: string[]) {
	for (const type of TYPES) {
		abacSystemHandle(type).can.mockImplementation(async () => types.includes(type));
	}
}

beforeEach(() => allow());

describe('getInfraMenu', () => {
	it('is null for someone with no system grant, so no infra URL reaches them', async () => {
		expect(await getInfraMenu('u1')).toBeNull();
	});

	it('lists only the pages the user may open', async () => {
		allow('platform_user', 'email_log');
		expect(await hrefs()).toEqual(['/infra/users', '/infra/settings/email/log']);
	});

	it('lists every page for someone who may open them all', async () => {
		allow(...TYPES);
		expect(await hrefs()).toHaveLength(9);
	});
});
