<script lang="ts">
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import MemberTable, { type Member } from '$components/data-display/member-table/MemberTable.svelte';
	import InviteLinksSection from './InviteLinksSection.svelte';
	import { MEMBER_SORTS, type MemberSort } from '$lib/shared/types/member-sort.types';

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
		/** What the members are filtered by. */
		search?: string;
		sort?: MemberSort;
		inviteLinks: InviteLink[];
		slugInviteEnabled: boolean;
		orgSlug: string;
		/** The viewer, who is never offered their own removal. */
		currentUserId?: string;
		/** Removes the members with these user ids. */
		onRemove: (userIds: string[]) => Promise<void>;
		onCreateLink: (expiresAt: string | null) => Promise<void>;
		onRevokeLink: (id: string) => Promise<void>;
		onToggleSlugInvite: (enabled: boolean) => Promise<void>;
	}

	const {
		members,
		totalCount: totalCountProp,
		page = 1,
		pageSize = 100,
		search = '',
		sort = 'name',
		inviteLinks,
		slugInviteEnabled,
		orgSlug,
		currentUserId,
		onRemove,
		onCreateLink,
		onRevokeLink,
		onToggleSlugInvite
	}: Props = $props();

	const totalCount = $derived(totalCountProp ?? members.length);

	const SORT_LABELS: Record<MemberSort, string> = {
		name: 'Name',
		newest: 'Newest members',
		oldest: 'Oldest members'
	};

	/** The address of this list with its search and sort kept. */
	function listHref(target: { page?: number; sort?: MemberSort }): string {
		const params = new SvelteURLSearchParams();
		if (search) params.set('q', search);
		const order = target.sort ?? sort;
		if (order !== 'name') params.set('sort', order);
		if (target.page && target.page > 1) params.set('page', String(target.page));
		return `?${params}`;
	}

	const memberHref = (member: Member) => `/o/${orgSlug}/s/members/${member.member_id}`;
</script>

<PageHeader title="Members" subheading="Manage who has access to this organization." />

<div class="p-6 space-y-6">
	<MemberTable
		title="All Members"
		{members}
		{totalCount}
		{page}
		{pageSize}
		{search}
		{sort}
		sortItems={MEMBER_SORTS.map((option) => ({
			label: SORT_LABELS[option],
			href: listHref({ sort: option }),
			active: option === sort
		}))}
		{memberHref}
		empty="No members yet."
		removeLabel="Remove member"
		removeDescription="They lose access to this organization and their roles in it."
		{onRemove}
		canRemove={(member) => member.id !== currentUserId}
		pageHref={(target) => listHref({ page: target })}
	/>

	<InviteLinksSection
		{inviteLinks}
		{slugInviteEnabled}
		{orgSlug}
		onCreate={onCreateLink}
		onRevoke={onRevokeLink}
		onToggleSlug={onToggleSlugInvite}
	/>
</div>
