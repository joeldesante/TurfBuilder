import { describe, it, expect } from 'vitest';
import { buildInfraNav, isInfraNavActive } from './infra-nav.util';

const hrefs = (groups: ReturnType<typeof buildInfraNav>) => groups.flatMap((g) => g.links.map((l) => l.href));

describe('buildInfraNav', () => {
	it('lists the infra pages', () => {
		const all = hrefs(buildInfraNav());
		expect(all).toContain('/infra');
		expect(all).toContain('/infra/audit');
		expect(all).toContain('/infra/settings/email/templates');
		expect(all).not.toContain('/infra/admins');
	});

	it('drops pages the user may not read, and groups left empty', () => {
		const groups = buildInfraNav([], (resource) => resource === 'audit_log');
		expect(groups).toEqual([
			{ label: 'Administration', links: [{ label: 'Audit log', href: '/infra/audit', icon: 'audit' }] }
		]);
	});

	it('ends with the external tools, marked as external', () => {
		const groups = buildInfraNav([{ label: 'Analytics', url: 'https://a.example.com' }]);
		expect(groups.at(-1)).toEqual({
			label: 'External tools',
			links: [{ label: 'Analytics', href: 'https://a.example.com', icon: 'external', external: true }]
		});
	});
});

describe('isInfraNavActive', () => {
	const all = ['/infra', '/infra/users', '/infra/settings', '/infra/settings/email/templates'];

	it('matches the overview only on itself', () => {
		expect(isInfraNavActive('/infra', '/infra', all)).toBe(true);
		expect(isInfraNavActive('/infra', '/infra/users', all)).toBe(false);
	});

	it('matches a section on its sub-pages', () => {
		expect(isInfraNavActive('/infra/users', '/infra/users/abc', all)).toBe(true);
	});

	it('lets the longer entry win', () => {
		expect(isInfraNavActive('/infra/settings', '/infra/settings/email/templates/x', all)).toBe(false);
		expect(isInfraNavActive('/infra/settings/email/templates', '/infra/settings/email/templates/x', all)).toBe(true);
	});
});
