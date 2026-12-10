<script lang="ts">
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import ReorderList from '$components/layout/reorder-list/ReorderList.svelte';
	import DotsSixVerticalIcon from 'phosphor-svelte/lib/DotsSixVertical';
	import PlusIcon from 'phosphor-svelte/lib/Plus';
	import TrashIcon from 'phosphor-svelte/lib/Trash';
	import CopyIcon from 'phosphor-svelte/lib/Copy';
	import ShieldIcon from 'phosphor-svelte/lib/Shield';

	interface Role {
		id: string;
		name: string;
		/** No stored role has this yet; when set, the role shows as granting everything. */
		is_owner?: boolean;
		is_default: boolean;
		/** Lower is higher priority. The administrator role has weight 0. */
		weight?: number;
		permissions: string[] | null;
	}

	interface Props {
		roles: Role[];
		roleDetailHref: (id: string) => string;
		onCreate: (name: string) => Promise<void>;
		onDelete: (id: string) => Promise<void>;
		/** Called with the id of the role to copy. The copy keeps the same permissions. */
		onDuplicate?: (id: string) => Promise<void>;
		/** Called when New Role is pressed. Until the create flow exists nothing is wired to it. */
		onNewRole?: () => void;
	}

	const { roles, roleDetailHref, onCreate, onDelete, onDuplicate, onNewRole }: Props = $props();

	let newRoleName = $state('');
	let creating = $state(false);
	let createError = $state<string | null>(null);
	let deletingId = $state<string | null>(null);
	let duplicatingId = $state<string | null>(null);

	async function handleCreate() {
		if (!newRoleName.trim()) return;
		creating = true;
		createError = null;
		try {
			await onCreate(newRoleName.trim());
			newRoleName = '';
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Failed to create role.';
		} finally {
			creating = false;
		}
	}

	async function handleDelete(id: string) {
		deletingId = id;
		try {
			await onDelete(id);
		} finally {
			deletingId = null;
		}
	}

	async function handleDuplicate(id: string) {
		duplicatingId = id;
		try {
			await onDuplicate?.(id);
		} finally {
			duplicatingId = null;
		}
	}

	// The order is UI only for now: nothing is saved, so it resets on reload.
	// Roles that arrive later (or leave) keep their place among the others.
	let order = $state<string[]>([]);

	// The administrator is the owner role or the weight 0 role.
	const isTop = (r: Role) => !!r.is_owner || r.weight === 0;

	// The owner role is pinned above everything and the default (everyone) role
	// below everything. Neither takes part in the reordering, so nothing can be
	// dropped above the first or below the last.
	const ownerRoles = $derived(roles.filter(isTop));
	const defaultRoles = $derived(roles.filter((r) => r.is_default && !isTop(r)));

	const orderedIds = $derived.by(() => {
		const ids = roles.filter((r) => !isTop(r) && !r.is_default).map((r) => r.id);
		const kept = order.filter((id) => ids.includes(id));
		return [...kept, ...ids.filter((id) => !kept.includes(id))];
	});

	function roleById(id: string): Role {
		return roles.find((r) => r.id === id)!;
	}

	function handleReorder(ids: string[]) {
		order = ids;
	}
</script>

{#snippet roleRow(role: Role, dragging: boolean)}
	<div
		class="relative grid grid-cols-[1.5rem_1fr_10rem_5rem_5.5rem] items-center gap-3 rounded-md border bg-surface px-3 py-2 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary {dragging
			? 'border-outline shadow-md'
			: 'border-outline-subtle hover:bg-surface-container-high'}"
	>
		{#if isTop(role) || role.is_default}
			<!-- Pinned roles cannot be moved, so they get no handle. -->
			<span aria-hidden="true"></span>
		{:else}
			<span
				class="cursor-grab touch-none text-on-surface-subtle active:cursor-grabbing"
				role="img"
				aria-label="Drag to reorder {role.name}"
			>
				<DotsSixVerticalIcon class="size-5" />
			</span>
		{/if}
		<a
			href={roleDetailHref(role.id)}
			draggable="false"
			class="flex items-center gap-2 font-medium text-on-surface no-underline outline-none select-none [-webkit-user-drag:none] after:absolute after:inset-0 after:content-['']"
		>
			{#if role.is_owner}
				<ShieldIcon class="size-4 text-primary" />
			{/if}
			{role.name}
		</a>
		<span class="text-on-surface-subtle">
			{#if role.is_owner}
				All permissions
			{:else}
				{role.permissions?.length ?? 0}
			{/if}
		</span>
		<span class="text-on-surface-subtle">{role.is_default ? 'Yes' : '—'}</span>
		<span class="relative z-10 flex justify-end">
			{#if onDuplicate && !isTop(role)}
				<Button
					variant="ghost"
					size="sm"
					iconOnly
					aria-label="Duplicate role"
					loading={duplicatingId === role.id}
					onclick={() => handleDuplicate(role.id)}
				>
					<CopyIcon />
				</Button>
			{/if}
			{#if !isTop(role) && !role.is_default}
				<Button
					variant="ghost"
					size="sm"
					iconOnly
					aria-label="Delete role"
					loading={deletingId === role.id}
					onclick={() => handleDelete(role.id)}
				>
					<TrashIcon />
				</Button>
			{/if}
		</span>
	</div>
{/snippet}

<PageHeader title="Roles">
	{#snippet actions()}
		<Button onclick={() => onNewRole?.()}>
			<PlusIcon />
			New Role
		</Button>
	{/snippet}
</PageHeader>

<div class="flex flex-col gap-2 p-6">
	{#if roles.length === 0}
		<p class="text-on-surface-subtle">No roles yet.</p>
	{:else}
		<div
			class="grid grid-cols-[1.5rem_1fr_10rem_5rem_5.5rem] items-center gap-3 px-3 text-sm text-on-surface-subtle"
			aria-hidden="true"
		>
			<span></span>
			<span>Role</span>
			<span>Permissions</span>
			<span>Default</span>
			<span></span>
		</div>

		{#if ownerRoles.length > 0}
			<ul class="flex flex-col gap-2" aria-label="Pinned roles">
				{#each ownerRoles as role (role.id)}
					<li class="list-none">{@render roleRow(role, false)}</li>
				{/each}
			</ul>
		{/if}

		<ReorderList
			ids={orderedIds}
			onReorder={handleReorder}
			axis="y"
			aria-label="Roles"
			class="flex flex-col gap-2"
			itemClass={() => 'list-none'}
		>
			{#snippet item(id, dragging)}
				{@const role = roleById(id)}
				{@render roleRow(role, dragging)}
			{/snippet}
		</ReorderList>

		{#if defaultRoles.length > 0}
			<ul class="flex flex-col gap-2" aria-label="Default role">
				{#each defaultRoles as role (role.id)}
					<li class="list-none">{@render roleRow(role, false)}</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>
