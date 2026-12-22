<script lang="ts">
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import DataTable, {
		type DataTableColumn
	} from '$components/data-display/data-table/DataTable.svelte';
	import Pagination from '$components/data-display/pagination/Pagination.svelte';
	import InviteLinksSection from './InviteLinksSection.svelte';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';

	interface Member {
		id: string;
		name: string;
		email: string;
	}

	interface InviteLink {
		id: string;
		created_at: string;
		expires_at: string | null;
	}

	interface Props {
		/** One page of members, already ordered and sliced by the server. */
		members: Member[];
		/** Every member across all pages. Defaults to the rows given. */
		totalCount?: number;
		/** 1-based index of the page in `members`. */
		page?: number;
		pageSize?: number;
		inviteLinks: InviteLink[];
		slugInviteEnabled: boolean;
		orgSlug: string;
		onRemove: (userId: string) => Promise<void>;
		onCreateLink: (expiresAt: string | null) => Promise<void>;
		onRevokeLink: (id: string) => Promise<void>;
		onToggleSlugInvite: (enabled: boolean) => Promise<void>;
	}

	const {
		members,
		totalCount: totalCountProp,
		page = 1,
		pageSize = 100,
		inviteLinks,
		slugInviteEnabled,
		orgSlug,
		onRemove,
		onCreateLink,
		onRevokeLink,
		onToggleSlugInvite
	}: Props = $props();

	const totalCount = $derived(totalCountProp ?? members.length);

	let removingId = $state<string | null>(null);

	async function handleRemove(userId: string) {
		removingId = userId;
		try {
			await onRemove(userId);
		} finally {
			removingId = null;
		}
	}

	const columns = $derived<DataTableColumn<Member>[]>([
		{ id: 'name', header: 'Name', cell: nameCell, class: 'font-medium' },
		{ id: 'email', header: 'Email', accessorKey: 'email', class: 'text-on-surface-subtle' },
		{
			id: 'actions',
			header: 'Actions',
			srOnlyHeader: true,
			align: 'right' as const,
			cell: actionsCell
		}
	]);
</script>

{#snippet nameCell({ row: member }: { value: unknown; row: Member })}
	{member.name}
{/snippet}

{#snippet actionsCell({ row: member }: { value: unknown; row: Member })}
	<Button
		variant="ghost"
		size="sm"
		iconOnly
		aria-label="Remove member"
		loading={removingId === member.id}
		onclick={() => handleRemove(member.id)}
	>
		<TrashIcon />
	</Button>
{/snippet}

<PageHeader title="Members" subheading="Manage who has access to this organization." />

<div class="p-6 space-y-6">
	<div class="rounded-lg border border-outline overflow-hidden">
		<Pagination {page} {totalCount} {pageSize} noun="members" />
		<DataTable
			data={members}
			{columns}
			getRowId={(member) => member.id}
			label="Members"
			empty="No members yet."
			bordered={false}
		/>
		<Pagination {page} {totalCount} {pageSize} noun="members" />
	</div>

	<InviteLinksSection
		{inviteLinks}
		{slugInviteEnabled}
		{orgSlug}
		onCreate={onCreateLink}
		onRevoke={onRevokeLink}
		onToggleSlug={onToggleSlugInvite}
	/>
</div>
