import type { SidebarNavEntry } from '$components/layout/fragments/sidebar/types';
import type { NavAccess } from '$lib/shared/types/nav-access.types';
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';
import PersonSimpleWalkIcon from 'phosphor-svelte/lib/PersonSimpleWalkIcon';
import UsersIcon from 'phosphor-svelte/lib/UsersIcon';
import IdentificationBadgeIcon from 'phosphor-svelte/lib/IdentificationBadgeIcon';
import MapPinIcon from 'phosphor-svelte/lib/MapPinIcon';
import MapTrifoldIcon from 'phosphor-svelte/lib/MapTrifoldIcon';
import ClipboardTextIcon from 'phosphor-svelte/lib/ClipboardTextIcon';
import ListChecksIcon from 'phosphor-svelte/lib/ListChecksIcon';
// import PuzzlePieceIcon from 'phosphor-svelte/lib/PuzzlePieceIcon';
import GlobeIcon from 'phosphor-svelte/lib/GlobeIcon';
import FilesIcon from 'phosphor-svelte/lib/FilesIcon';
import StackIcon from 'phosphor-svelte/lib/StackIcon';
import CircleIcon from 'phosphor-svelte/lib/CircleIcon';
import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
import ScrollIcon from 'phosphor-svelte/lib/ScrollIcon';
import ListBulletsIcon from 'phosphor-svelte/lib/ListBulletsIcon';
import FunnelIcon from 'phosphor-svelte/lib/FunnelIcon';
import DatabaseIcon from 'phosphor-svelte/lib/DatabaseIcon';
import GearIcon from 'phosphor-svelte/lib/GearIcon';
// import HardDrivesIcon from 'phosphor-svelte/lib/HardDrivesIcon';
import ChartPieSliceIcon from 'phosphor-svelte/lib/ChartPieSliceIcon';

interface ActivePlugin {
	navEntries: SidebarNavEntry[];
}

interface BucketFilter {
	people: { enabled: boolean };
	locations: { enabled: boolean };
}

interface Bucket {
	id: string;
	name: string;
	slug: string;
	filter?: BucketFilter;
	/** This bucket's own answers, over the org-wide ones. */
	access?: Partial<NavAccess>;
}

export function buildBucketNav(
	orgSlug: string,
	bucketSlug: string,
	filter?: BucketFilter,
	locationCount?: number | null,
	access?: NavAccess
): SidebarNavEntry[] {
	const base = `/o/${orgSlug}/s/universe/buckets/${bucketSlug}`;
	const entries: SidebarNavEntry[] = [
		{
			kind: 'section',
			section: {
				label: 'Entities',
				icon: GlobeIcon,
				items: [
					{ label: 'Filters', href: `${base}/filters`, icon: FunnelIcon },
					...(filter?.people.enabled
						? [{ label: 'People', href: `${base}/people`, icon: UsersIcon }]
						: []),
					...(filter?.locations.enabled
						? [
								{
									label: 'Locations',
									href: `${base}/locations`,
									icon: MapPinIcon,
									badge: locationCount ?? undefined,
									badgeLabel: `${locationCount === 1 ? 'location' : 'locations'} matching the current filters`
								}
							]
						: []),
					{ label: 'Scripts', href: `${base}/scripts`, icon: ScrollIcon },
					{ label: 'Surveys', href: `${base}/surveys`, icon: ClipboardTextIcon }
				]
			}
		},
		{
			kind: 'section',
			section: {
				label: 'Data',
				icon: FilesIcon,
				items: [{ label: 'Lists', href: `${base}/lists`, icon: ListBulletsIcon }]
			}
		},
		{
			kind: 'section',
			section: {
				label: 'Manage',
				icon: GearIcon,
				items: [{ label: 'Settings', href: `${base}/settings`, icon: GearIcon }]
			}
		}
	];
	return permitted(entries, access, {
		[`${base}/filters`]: 'bucketFilters',
		[`${base}/people`]: 'people',
		[`${base}/locations`]: 'locations',
		[`${base}/scripts`]: 'scripts',
		[`${base}/surveys`]: 'surveys',
		[`${base}/lists`]: 'lists',
		[`${base}/settings`]: 'bucketSettings'
	});
}

export function buildStaffNav(
	orgSlug: string,
	plugins: ActivePlugin[] = [],
	buckets: Bucket[] = [],
	access?: NavAccess
): SidebarNavEntry[] {
	const coreNav: SidebarNavEntry[] = [
		{
			kind: 'item',
			item: { label: 'Dashboard', href: `/o/${orgSlug}/s/`, icon: SquaresFourIcon }
		},
		{
			kind: 'item',
			item: { label: 'Join', href: `/o/${orgSlug}/join`, icon: PersonSimpleWalkIcon }
		},
		{
			kind: 'section',
			section: {
				label: 'Universe',
				icon: GlobeIcon,
				items: [
					{
						label: 'Buckets',
						icon: StackIcon,
						defaultOpen: true,
						items: [
							...buckets.map((b) => ({
								label: b.name,
								href: `/o/${orgSlug}/s/universe/buckets/${b.slug}${bucketSection(b, access && { ...access, ...b.access })}`,
								icon: CircleIcon
							})),
							...(access?.createBucket === false
								? []
								: [
										{
											label: 'Create New Bucket',
											href: `/o/${orgSlug}/s/universe/buckets/new`,
											icon: PlusIcon
										}
									])
						]
					},
					{
						label: 'Data',
						icon: DatabaseIcon,
						items: [
							{
								label: 'Contacts',
								href: `/o/${orgSlug}/s/universe/data/contacts`,
								icon: UsersIcon
							},
							{
								label: 'Contact schemas',
								href: `/o/${orgSlug}/s/universe/data/contact-schemas`,
								icon: ListChecksIcon
							},
							{
								label: 'Map Editor',
								href: `/o/${orgSlug}/s/universe/data/map-editor`,
								icon: MapTrifoldIcon
							}
						]
					},
					{ label: 'Metrics', href: `/o/${orgSlug}/s/universe/metrics`, icon: ChartPieSliceIcon }
				]
			}
		},
		{
			kind: 'section',
			section: {
				label: 'Organization',
				icon: UsersIcon,
				items: [
					{ label: 'Members', href: `/o/${orgSlug}/s/members`, icon: UsersIcon },
					{ label: 'Roles', href: `/o/${orgSlug}/s/roles`, icon: IdentificationBadgeIcon }
					// Integrations tab hidden from sidebar; page kept for later use.
					// { label: 'Integrations', href: `/o/${orgSlug}/s/universe/data/integrations`, icon: HardDrivesIcon },
					// Addons tab hidden from sidebar; page kept for later use.
					// { label: 'Addons', href: `/o/${orgSlug}/s/addons`, icon: PuzzlePieceIcon }
				]
			}
		}
	];

	const pluginNav = plugins.flatMap((p) => p.navEntries);

	const staff = `/o/${orgSlug}/s`;
	const allowed = permitted(coreNav, access, {
		[`${staff}/`]: 'dashboard',
		[`${staff}/universe/data/contacts`]: 'contacts',
		[`${staff}/universe/data/contact-schemas`]: 'contactSchemas',
		[`${staff}/universe/data/map-editor`]: 'mapEditor',
		[`${staff}/universe/metrics`]: 'metrics',
		[`${staff}/members`]: 'members',
		[`${staff}/roles`]: 'roles'
	});

	return [...allowed, ...pluginNav];
}

/**
 * The section a bucket's link opens. Locations when it has them, which is where
 * the bucket's own address redirects (skipping the redirect saves loading the
 * bucket twice), and for someone who cannot see those, the first one they can.
 */
function bucketSection(bucket: Bucket, access?: NavAccess): string {
	if (!access || access.locations) return bucket.filter?.locations.enabled ? '/locations' : '';
	const section = (['scripts', 'surveys', 'lists'] as const).find((key) => access[key]);
	return section ? `/${section}` : '';
}

/**
 * The entries without the links the user cannot open, and without the groups
 * that leaves empty. `needs` names the access each link takes, by its address.
 */
function permitted(
	entries: SidebarNavEntry[],
	access: NavAccess | undefined,
	needs: Record<string, keyof NavAccess>
): SidebarNavEntry[] {
	if (!access) return entries;

	type Link = { href?: string; items?: Link[] };
	const open = (link: Link): Link[] => {
		if (link.items) {
			const items = link.items.flatMap(open);
			return items.length ? [{ ...link, items }] : [];
		}
		const key = link.href ? needs[link.href] : undefined;
		return key && !access[key] ? [] : [link];
	};

	return entries.flatMap((entry): SidebarNavEntry[] => {
		if (entry.kind === 'item') return open(entry.item as Link).length ? [entry] : [];
		if (entry.kind === 'section') {
			const items = (entry.section.items as Link[]).flatMap(open) as typeof entry.section.items;
			return items.length ? [{ ...entry, section: { ...entry.section, items } }] : [];
		}
		return [entry];
	});
}
