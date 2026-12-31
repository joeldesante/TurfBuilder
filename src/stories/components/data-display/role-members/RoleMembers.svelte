<script lang="ts">
	import { onMount } from 'svelte';
	import MemberTable from '$components/data-display/member-table/MemberTable.svelte';
	import { errorMessage } from '$lib/client/api';
	import { MEMBER_SORTS, type MemberSort } from '$lib/shared/types/member-sort.types';
	import type { Page } from '$lib/shared/utils/pagination.util';
	import type { RoleMember, RoleMemberQuery } from '$lib/shared/types/roles.types';

	interface Props {
		/** Fetches one page of the role's members. Remount (`{#key}`) to show another role's. */
		load: (query: RoleMemberQuery) => Promise<Page<RoleMember>>;
		memberHref: (member: { member_id: string }) => string;
		/** Takes the role away from a member. */
		onRemove: (member: { member_id: string }) => Promise<void>;
	}

	const { load, memberHref, onRemove }: Props = $props();

	const SORT_LABELS: Record<MemberSort, string> = {
		name: 'Name',
		newest: 'Newest members',
		oldest: 'Oldest members'
	};

	let result = $state.raw<Page<RoleMember> | null>(null);
	let failure = $state<string | null>(null);
	/** What the shown rows answer. */
	let shown = $state.raw<RoleMemberQuery>({ page: 1, q: '', sort: 'name' });
	/** The last thing asked for, so a slower, older answer is dropped. */
	let wanted = shown;

	async function show(change: Partial<RoleMemberQuery>) {
		const query = { ...wanted, ...change };
		wanted = query;
		failure = null;
		try {
			const next = await load(query);
			if (wanted !== query) return;
			result = next;
			shown = query;
		} catch (e) {
			if (wanted === query) failure = errorMessage(e);
		}
	}

	async function remove(userIds: string[]) {
		try {
			for (const member of result?.items.filter((m) => userIds.includes(m.id)) ?? []) {
				await onRemove(member);
			}
		} finally {
			// Some may be gone even when a later one was refused.
			await show({});
		}
	}

	onMount(() => {
		show({});
	});
</script>

{#if failure}
	<p role="alert" class="text-sm text-error">{failure}</p>
{:else if result}
	<MemberTable
		title="Role Members"
		nameOnly
		members={result.items}
		totalCount={result.totalCount}
		page={result.page}
		pageSize={result.pageSize}
		search={shown.q}
		sort={shown.sort}
		sortItems={MEMBER_SORTS.map((sort) => ({
			label: SORT_LABELS[sort],
			active: sort === shown.sort,
			onclick: () => show({ sort, page: 1 })
		}))}
		{memberHref}
		empty="Nobody has this role."
		removeLabel="Remove from role"
		removeDescription="They lose this role."
		canRemove={(member) => !!result?.items.find((m) => m.id === member.id)?.removable}
		onRemove={remove}
		onSearch={(q) => show({ q, page: 1 })}
		onPage={(page) => show({ page })}
	/>
{:else}
	<p class="text-sm text-on-surface-subtle">Loading members...</p>
{/if}
