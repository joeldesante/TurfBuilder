import type { SidebarNavEntry } from '$components/layout/fragments/sidebar/types';
import { can } from '$lib/auth-helpers';
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon';
import PersonSimpleWalkIcon from 'phosphor-svelte/lib/PersonSimpleWalkIcon';
import UsersIcon from 'phosphor-svelte/lib/UsersIcon';
import MapPinIcon from 'phosphor-svelte/lib/MapPinIcon';
import MapTrifoldIcon from 'phosphor-svelte/lib/MapTrifoldIcon';
import ClipboardTextIcon from 'phosphor-svelte/lib/ClipboardTextIcon';
import ShieldIcon from 'phosphor-svelte/lib/ShieldIcon';
import ListChecksIcon from 'phosphor-svelte/lib/ListChecksIcon';
// import PuzzlePieceIcon from 'phosphor-svelte/lib/PuzzlePieceIcon';
import GlobeIcon from 'phosphor-svelte/lib/GlobeIcon';
// import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon';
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
	requiredPermission?: { resource: string; action: string };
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
}

export function buildBucketNav(
	orgSlug: string,
	bucketSlug: string,
	filter?: BucketFilter,
	locationCount?: number | null
): SidebarNavEntry[] {
	const base = `/o/${orgSlug}/s/universe/buckets/${bucketSlug}`;
	return [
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
}

export function buildStaffNav(
	orgSlug: string,
	plugins: ActivePlugin[] = [],
	org?: App.Locals['organization'],
	buckets: Bucket[] = []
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
					// Quick Search tab hidden from sidebar; page kept for later use.
					// { label: 'Quick Search', href: `/o/${orgSlug}/s/universe/search`, icon: MagnifyingGlassIcon },
					{
						label: 'Buckets',
						icon: StackIcon,
						defaultOpen: true,
						items: [
							...buckets.map((b) => ({
								label: b.name,
								// Straight to Locations when the bucket has them, which is where the bucket's own
								// address redirects; skipping the redirect saves loading the bucket twice.
								href: `/o/${orgSlug}/s/universe/buckets/${b.slug}${b.filter?.locations.enabled ? '/locations' : ''}`,
								icon: CircleIcon
							})),
							{
								label: 'Create New Bucket',
								href: `/o/${orgSlug}/s/universe/buckets/new`,
								icon: PlusIcon
							}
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
					{ label: 'Roles', href: `/o/${orgSlug}/s/settings/roles`, icon: ShieldIcon }
					// Integrations tab hidden from sidebar; page kept for later use.
					// { label: 'Integrations', href: `/o/${orgSlug}/s/universe/data/integrations`, icon: HardDrivesIcon },
					// Addons tab hidden from sidebar; page kept for later use.
					// ...(can(org, 'plugin', 'manage')
					// 	? [{ label: 'Addons', href: `/o/${orgSlug}/s/addons`, icon: PuzzlePieceIcon }]
					// 	: [])
				]
			}
		}
	];

	const pluginNav = plugins.flatMap((p) => {
		if (
			p.requiredPermission &&
			!can(org, p.requiredPermission.resource, p.requiredPermission.action)
		) {
			return [];
		}
		return p.navEntries;
	});

	return [...coreNav, ...pluginNav];
}
