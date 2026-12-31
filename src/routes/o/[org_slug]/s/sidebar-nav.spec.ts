import { describe, it, expect } from 'vitest';
import { buildBucketNav, buildStaffNav } from './sidebar-nav';

describe('buildBucketNav', () => {
	it('puts Settings in its own section, after the others', () => {
		const sections = buildBucketNav('acme', 'voters').flatMap((entry) =>
			entry.kind === 'section' ? [entry.section] : []
		);

		const last = sections[sections.length - 1];
		expect(last.label).toBe('Manage');
		expect(last.items).toEqual([
			expect.objectContaining({
				label: 'Settings',
				href: '/o/acme/s/universe/buckets/voters/settings'
			})
		]);
	});

	it('keeps Settings out of the Entities and Data sections', () => {
		const others = buildBucketNav('acme', 'voters').flatMap((entry) =>
			entry.kind === 'section' && entry.section.label !== 'Manage' ? entry.section.items : []
		);

		expect(others.some((item) => 'href' in item && item.href.endsWith('/settings'))).toBe(false);
	});

	it('shows the Settings section whether or not the bucket has people or locations', () => {
		const withNothing = buildBucketNav('acme', 'voters', {
			people: { enabled: false },
			locations: { enabled: false }
		});

		expect(
			withNothing.some((entry) => entry.kind === 'section' && entry.section.label === 'Manage')
		).toBe(true);
	});
});

describe('buildStaffNav bucket links', () => {
	const off = { enabled: false };
	const on = { enabled: true };
	const hrefs = (filter: { people: { enabled: boolean }; locations: { enabled: boolean } }) => {
		const nav = buildStaffNav('acme', [], [{ id: 'b1', name: 'Voters', slug: 'voters', filter }]);
		return JSON.stringify(nav);
	};

	it("goes straight to a bucket's locations when it has them, skipping the redirect", () => {
		expect(hrefs({ people: off, locations: on })).toContain(
			'"/o/acme/s/universe/buckets/voters/locations"'
		);
	});

	it('leaves the choice to the bucket page when it has no locations', () => {
		expect(hrefs({ people: on, locations: off })).toContain('"/o/acme/s/universe/buckets/voters"');
	});
});

describe('access', () => {
	const none = Object.fromEntries(
		[
			'dashboard',
			'createBucket',
			'contacts',
			'contactSchemas',
			'mapEditor',
			'metrics',
			'members',
			'roles',
			'bucketFilters',
			'bucketSettings',
			'people',
			'locations',
			'scripts',
			'surveys',
			'lists'
		].map((key) => [key, false])
	) as never;

	it('leaves out links that cannot be opened and the groups left empty', () => {
		const labels = JSON.stringify(buildStaffNav('acme', [], [], none));
		expect(labels).toContain('Join');
		for (const hidden of ['Dashboard', 'Roles', 'Organization', 'Universe']) {
			expect(labels).not.toContain(hidden);
		}
	});

	it('keeps a readable bucket even if it is named like a page', () => {
		const buckets = [{ id: 'b', name: 'Roles', slug: 'roles' }];
		expect(JSON.stringify(buildStaffNav('acme', [], buckets, none))).toContain('buckets/roles');
	});

	it('shows nothing inside a bucket without access', () => {
		expect(buildBucketNav('acme', 'b', undefined, null, none)).toEqual([]);
	});
});
