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

/** The platform resource types a page can need a system grant of `read` on. */
export type InfraResource =
	| 'platform_metric'
	| 'platform_organization'
	| 'platform_user'
	| 'audit_log'
	| 'system_setting'
	| 'email_template'
	| 'email_log'
	| 'system_health';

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

const PAGES: { label: string | null; entries: (InfraNavLink & { resource: InfraResource })[] }[] = [
	{
		label: null,
		entries: [
			{ label: 'Overview', href: '/infra', icon: 'overview', resource: 'platform_metric' },
			{ label: 'Metrics', href: '/infra/metrics', icon: 'metrics', resource: 'platform_metric' },
			{ label: 'Organizations', href: '/infra/orgs', icon: 'organizations', resource: 'platform_organization' },
			{ label: 'Users', href: '/infra/users', icon: 'users', resource: 'platform_user' }
		]
	},
	{
		label: 'Administration',
		entries: [
			{ label: 'Audit log', href: '/infra/audit', icon: 'audit', resource: 'audit_log' }
		]
	},
	{
		label: 'Settings',
		entries: [
			{ label: 'General', href: '/infra/settings', icon: 'settings', resource: 'system_setting' },
			{ label: 'Email templates', href: '/infra/settings/email/templates', icon: 'email', resource: 'email_template' },
			{ label: 'Email log', href: '/infra/settings/email/log', icon: 'email-log', resource: 'email_log' }
		]
	},
	{
		label: 'System',
		entries: [
			{ label: 'Health', href: '/infra/system', icon: 'health', resource: 'system_health' }
		]
	}
];

/**
 * The infra pages `canRead` allows, grouped as the sidebar shows them, then the
 * external tools. Groups left with no pages are dropped.
 */
export function buildInfraNav(
	externalLinks: ExternalLink[] = [],
	canRead: (resource: InfraResource) => boolean = () => true
): InfraNavGroup[] {
	const groups: InfraNavGroup[] = PAGES.map((group) => ({
		label: group.label,
		links: group.entries
			.filter((entry) => canRead(entry.resource))
			.map(({ label, href, icon }) => ({ label, href, icon }))
	})).filter((group) => group.links.length > 0);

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
