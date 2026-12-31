<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Dialog } from 'bits-ui';
	import { PlusIcon, XIcon } from 'phosphor-svelte';
	import Button from '$components/actions/button/Button.svelte';
	import Avatar from '$components/data-display/avatar/Avatar.svelte';
	import TextInput from '$components/data-inputs/text-input/TextInput.svelte';
	import MemberTable from '$components/data-display/member-table/MemberTable.svelte';
	import { errorMessage } from '$lib/client/api';
	import { MEMBER_SORTS, type MemberSort } from '$lib/shared/types/member-sort.types';
	import type { Page } from '$lib/shared/utils/pagination.util';
	import type { RoleCandidates, RoleMember, RoleMemberQuery } from '$lib/shared/types/roles.types';

	interface Props {
		/** Fetches one page of the role's members. Remount (`{#key}`) to show another role's. */
		load: (query: RoleMemberQuery) => Promise<Page<RoleMember> & { canAdd?: boolean }>;
		memberHref: (member: { member_id: string }) => string;
		/** Takes the role away from a member. */
		onRemove: (member: { member_id: string }) => Promise<void>;
		/** Searches those who can be given the role. Adding shows only when `load` says `canAdd`. */
		loadCandidates?: (q: string) => Promise<RoleCandidates>;
		onAdd?: (member: { member_id: string }) => Promise<void>;
	}

	const {
		load,
		memberHref,
		onRemove,
		loadCandidates = async () => ({ items: [], more: false }),
		onAdd = async () => {}
	}: Props = $props();

	let adding = $state(false);
	let query = $state('');
	let candidates = $state.raw<RoleCandidates | null>(null);
	let saving = $state(false);
	/** The latest search, so a slower, older answer is dropped. */
	let searched = '';

	async function search(q: string) {
		searched = q;
		try {
			const found = await loadCandidates(q);
			if (searched === q) candidates = found;
		} catch (e) {
			if (searched === q) toast.error(errorMessage(e));
		}
	}

	function openAdd() {
		query = '';
		candidates = null;
		adding = true;
		search('');
	}

	async function add(member: { member_id: string }) {
		saving = true;
		try {
			await onAdd(member);
			adding = false;
			await show({});
		} catch (e) {
			toast.error(errorMessage(e));
		} finally {
			saving = false;
		}
	}

	const SORT_LABELS: Record<MemberSort, string> = {
		name: 'Name',
		newest: 'Newest members',
		oldest: 'Oldest members'
	};

	let result = $state.raw<(Page<RoleMember> & { canAdd?: boolean }) | null>(null);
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
	{#if result.canAdd}
		<div class="mb-3 flex justify-end">
			<Button type="button" size="sm" onclick={openAdd}>
				<PlusIcon />
				Add Member
			</Button>
		</div>
	{/if}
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

<Dialog.Root bind:open={adding}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
		<Dialog.Content
			class="fixed left-1/2 top-1/2 z-50 flex max-h-[min(36rem,80vh)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl bg-surface p-6 shadow-lg"
		>
			<div class="flex items-center justify-between">
				<Dialog.Title class="text-lg font-semibold text-on-surface">Add Member</Dialog.Title>
				<Dialog.Close class="cursor-pointer rounded-sm p-1" aria-label="Close">
					<XIcon />
				</Dialog.Close>
			</div>

			<TextInput
				type="search"
				placeholder="Search by name or email"
				aria-label="Search members"
				bind:value={query}
				oninput={() => search(query)}
			/>

			<div class="min-h-48 flex-1 overflow-y-auto">
				{#if !candidates}
					<p class="px-2 text-sm text-on-surface-subtle">Loading members...</p>
				{:else if candidates.items.length}
					<ul>
						{#each candidates.items as person (person.member_id)}
							<li>
								<button
									type="button"
									class="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface-container focus-visible:outline-2 disabled:opacity-50"
									disabled={saving}
									onclick={() => add(person)}
								>
									<span aria-hidden="true"><Avatar username={person.name} size="sm" /></span>
									<span class="flex min-w-0 flex-col">
										<span class="truncate text-sm font-medium text-on-surface">{person.name}</span>
										<span class="truncate text-xs text-on-surface-subtle">{person.email}</span>
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="px-2 text-sm text-on-surface-subtle">
						{query.trim() ? 'No one matches that search.' : 'There is no one you can add.'}
					</p>
				{/if}
				{#if candidates?.more}
					<p class="px-2 pt-1 text-xs text-on-surface-subtle">Search to see more members.</p>
				{/if}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
