import type { ExternalLink } from '$lib/shared/types/infra.types';

/** Icon names; the components that draw the nav map them to Phosphor icons. */
export type InfraNavIcon =
	| 'overview'
	| 'metrics'
	| 'organizations'
	| 'users'
	| 'audit'
	| 'settings'
	| 'email'
	| 'email-log'
	| 'health'
	| 'external';

export interface InfraNavLink {
	label: string;
	href: string;
	icon: InfraNavIcon;
	/** Opens outside the app, in a new tab. */
	external?: boolean;
}

export interface InfraNavGroup {
	/** Null for the top group, which has no heading. */
	label: string | null;
	links: InfraNavLink[];
}

const PAGES: { label: string | null; entries: InfraNavLink[] }[] = [
	{
		label: null,
		entries: [
			{ label: 'Overview', href: '/infra', icon: 'overview' },
			{ label: 'Metrics', href: '/infra/metrics', icon: 'metrics' },
			{ label: 'Organizations', href: '/infra/orgs', icon: 'organizations' },
			{ label: 'Users', href: '/infra/users', icon: 'users' }
		]
	},
	{
		label: 'Administration',
		entries: [
			{ label: 'Audit log', href: '/infra/audit', icon: 'audit' }
		]
	},
	{
		label: 'Settings',
		entries: [
			{ label: 'General', href: '/infra/settings', icon: 'settings' },
			{ label: 'Email templates', href: '/infra/settings/email/templates', icon: 'email' },
			{ label: 'Email log', href: '/infra/settings/email/log', icon: 'email-log' }
		]
	},
	{
		label: 'System',
		entries: [
			{ label: 'Health', href: '/infra/system', icon: 'health' }
		]
	}
];

/** The infra pages, grouped as the sidebar shows them, then the external tools. */
export function buildInfraNav(externalLinks: ExternalLink[] = []): InfraNavGroup[] {
	const groups: InfraNavGroup[] = PAGES.map((group) => ({
		label: group.label,
		links: group.entries
	}));

	if (externalLinks.length > 0) {
		groups.push({
			label: 'External tools',
			links: externalLinks.map((link) => ({ label: link.label, href: link.url, icon: 'external', external: true }))
		});
	}

	return groups;
}

/** Whether `href` is the nav entry for `path`: exact for the overview, by prefix for the rest. */
export function isInfraNavActive(href: string, path: string, allHrefs: string[]): boolean {
	const norm = (value: string) => (value.endsWith('/') ? value : `${value}/`);
	const target = norm(href);
	const current = norm(path);
	// A link whose href begins another link's (Settings before its email pages)
	// only matches exactly, so the longer one wins.
	const prefixOfOther = allHrefs.some((other) => norm(other) !== target && norm(other).startsWith(target));
	return prefixOfOther ? current === target : current.startsWith(target);
}
