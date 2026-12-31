<script lang="ts" module>
	/** One row of the table. */
	export interface Member {
		/** The user's id. */
		id: string;
		member_id: string;
		name: string;
		email: string;
		/** better-auth's member role: owner, admin, or member. */
		member_role?: string;
		joined_at: Date | string;
		account_created_at: Date | string;
		/** Highest first; null when the viewer may not see roles. */
		roles: string[] | null;
		/** YYYY-MM-DD, or null. */
		last_active_day: string | null;
	}
</script>

<script lang="ts">
	import type { RowSelectionState } from '@tanstack/table-core';
	import Badge from '$components/data-display/badge/Badge.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import DropdownMenu from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import Avatar from '$components/data-display/avatar/Avatar.svelte';
	import DataTable, {
		type DataTableColumn
	} from '$components/data-display/data-table/DataTable.svelte';
	import Pagination from '$components/data-display/pagination/Pagination.svelte';
	import Tooltip from '$components/feedback/tooltip/Tooltip.svelte';
	import TextInput from '$components/data-inputs/text-input/TextInput.svelte';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';
	import ArrowsDownUpIcon from 'phosphor-svelte/lib/ArrowsDownUpIcon';
	import CrownSimpleIcon from 'phosphor-svelte/lib/CrownSimpleIcon';
	import DotsThreeVerticalIcon from 'phosphor-svelte/lib/DotsThreeVerticalIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import UserIcon from 'phosphor-svelte/lib/UserIcon';
	import { errorMessage } from '$lib/client/api';
	import type { DropdownMenuEntry } from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import type { MemberSort } from '$lib/shared/types/member-sort.types';

	interface Props {
		/** The card's heading. */
		title: string;
		/** One page of members, already ordered and sliced by the server. */
		members: Member[];
		totalCount: number;
		page: number;
		pageSize: number;
		search: string;
		sort: MemberSort;
		sortItems: DropdownMenuEntry[];
		memberHref: (member: Member) => string;
		/** Shown when there is nobody and nothing was searched for. */
		empty: string;
		/** The row menu's wording for removal. */
		removeLabel: string;
		/** What the confirmation says removal does. */
		removeDescription: string;
		/** Removes the people with these user ids. A rejection is shown in the dialog. */
		onRemove: (userIds: string[]) => Promise<void>;
		canRemove?: (member: Member) => boolean;
		/** Leaves out every column but the name. */
		nameOnly?: boolean;
		/** Searches without leaving the page. Without it the search is a normal form. */
		onSearch?: (search: string) => void;
		/** Page links, or `onPage` to change page without leaving. */
		pageHref?: (page: number) => string;
		onPage?: (page: number) => void;
	}

	const {
		title,
		members,
		totalCount,
		page,
		pageSize,
		search,
		sort,
		sortItems,
		memberHref,
		empty,
		removeLabel,
		removeDescription,
		onRemove,
		canRemove = () => true,
		nameOnly = false,
		onSearch,
		pageHref,
		onPage
	}: Props = $props();

	function submitSearch(event: SubmitEvent) {
		if (!onSearch) return;
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		onSearch(String(new FormData(form).get('q') ?? '').trim());
	}

	const dateTime = (value: Date | string) =>
		new Date(value).toLocaleString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			hour: 'numeric',
			minute: '2-digit'
		});

	/** A day without a time, so it is read as UTC and shown as the same day. */
	const day = (value: string) =>
		new Date(value).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			timeZone: 'UTC'
		});

	let selected = $state<RowSelectionState>({});
	// Only rows still on screen count, so a removed or paged-away one is never acted on.
	const selectedIds = $derived(
		members.filter((m) => selected[m.id] && canRemove(m)).map((m) => m.id)
	);

	/** The user ids waiting for the dialog's confirmation. */
	let pending = $state<string[]>([]);
	let removing = $state(false);
	let removeError = $state<string | null>(null);

	function ask(userIds: string[]) {
		removeError = null;
		pending = userIds;
	}
	const pendingName = $derived(members.find((m) => m.id === pending[0])?.name);

	async function remove() {
		removing = true;
		try {
			await onRemove(pending);
			pending = [];
			selected = {};
		} catch (e) {
			removeError = errorMessage(e);
		} finally {
			removing = false;
		}
	}

	const allColumns: DataTableColumn<Member>[] = [
		{ id: 'name', header: 'Name', cell: nameCell },
		{ id: 'joined', header: 'Member Since', cell: joinedCell, hideBelow: 'md' },
		{ id: 'account', header: 'Account Created', cell: accountCell, hideBelow: 'xl' },
		{ id: 'roles', header: 'Roles', cell: rolesCell, hideBelow: 'sm' },
		{ id: 'active', header: 'Last Active', cell: activeCell, hideBelow: 'lg' },
		{
			id: 'actions',
			header: 'Actions',
			srOnlyHeader: true,
			align: 'right' as const,
			cell: actionsCell
		}
	];
	const columns = $derived(
		nameOnly ? allColumns.filter((c) => c.id === 'name' || c.id === 'actions') : allColumns
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- same-app paths built from the org slug and member id -->
{#snippet nameCell({ row: member }: { value: unknown; row: Member })}
	<div class="flex items-center gap-3">
		<Avatar username={member.name} />
		<div class="min-w-0">
			<a href={memberHref(member)} class="font-medium underline-offset-2 hover:underline">
				{member.name}
			</a>
			{#if member.member_role?.split(',').includes('owner')}
				<Tooltip text="Organization Owner" triggerClass="inline-flex align-text-top">
					<span role="img" aria-label="Organization Owner" class="flex">
						<CrownSimpleIcon weight="fill" class="size-4 text-warning" />
					</span>
				</Tooltip>
			{/if}
			<p class="truncate text-xs text-on-surface-subtle">{member.email}</p>
		</div>
	</div>
{/snippet}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

{#snippet joinedCell({ row: member }: { value: unknown; row: Member })}
	{dateTime(member.joined_at)}
{/snippet}

{#snippet accountCell({ row: member }: { value: unknown; row: Member })}
	{dateTime(member.account_created_at)}
{/snippet}

{#snippet rolesCell({ row: member }: { value: unknown; row: Member })}
	{#if member.roles?.length}
		<div class="flex items-center gap-1">
			<Badge variant="success" size="sm">{member.roles[0]}</Badge>
			{#if member.roles.length > 1}
				<Badge variant="success" size="sm" title={member.roles.slice(1).join(', ')}>
					+{member.roles.length - 1}
				</Badge>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet activeCell({ row: member }: { value: unknown; row: Member })}
	<span class="text-on-surface-subtle">
		{member.last_active_day ? day(member.last_active_day) : 'Never'}
	</span>
{/snippet}

{#snippet actionsCell({ row: member }: { value: unknown; row: Member })}
	<div class="flex justify-end gap-1">
		<Button
			variant="ghost"
			size="sm"
			iconOnly
			href={memberHref(member)}
			aria-label="View {member.name}"
		>
			<UserIcon />
		</Button>
		{#if canRemove(member)}
			<DropdownMenu
				items={[
					{
						label: removeLabel,
						icon: TrashIcon,
						variant: 'destructive',
						onclick: () => ask([member.id])
					}
				]}
			>
				{#snippet trigger(props)}
					<Button {...props} variant="ghost" size="sm" iconOnly aria-label="More for {member.name}">
						<DotsThreeVerticalIcon />
					</Button>
				{/snippet}
			</DropdownMenu>
		{/if}
	</div>
{/snippet}

<div class="rounded-lg border border-outline overflow-hidden">
	<div class="flex flex-wrap items-center gap-2 border-b border-outline-subtle px-4 py-3">
		<h2 class="mr-auto font-semibold text-on-surface">{title}</h2>
		<form method="GET" role="search" class="w-full sm:w-72" onsubmit={submitSearch}>
			{#if sort !== 'name'}
				<input type="hidden" name="sort" value={sort} />
			{/if}
			<TextInput
				type="search"
				name="q"
				value={search}
				placeholder="Search by name or email"
				aria-label="Search members"
			/>
		</form>
		<DropdownMenu items={sortItems}>
			{#snippet trigger(props)}
				<Button {...props} variant="outline">
					<ArrowsDownUpIcon />
					Sort
				</Button>
			{/snippet}
		</DropdownMenu>
		<Button variant="outline" disabled={selectedIds.length === 0} onclick={() => ask(selectedIds)}>
			Remove selected
		</Button>
	</div>
	{#key `${page} ${sort} ${search}`}
		<DataTable
			data={members}
			{columns}
			selectable
			bind:selected
			getRowId={(member) => member.id}
			label="Members"
			empty={search ? 'No members match your search.' : empty}
			bordered={false}
		/>
	{/key}
	<Pagination {page} {totalCount} {pageSize} noun="members" href={pageHref} {onPage} />
</div>

<ConfirmDialog
	open={pending.length > 0}
	title={pending.length === 1 ? `Remove ${pendingName}?` : `Remove ${pending.length} members?`}
	description={removeDescription}
	confirmLabel="Remove"
	destructive
	loading={removing}
	error={removeError}
	onConfirm={remove}
	onCancel={() => (pending = [])}
/>
