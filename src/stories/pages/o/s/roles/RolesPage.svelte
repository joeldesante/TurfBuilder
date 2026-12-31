<script lang="ts">
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import Button from '$components/actions/button/Button.svelte';
	import { LockSimpleIcon, PlusIcon } from 'phosphor-svelte';
	import ReorderList from '$components/layout/reorder-list/ReorderList.svelte';
	import RoleForm from '$components/data-inputs/role-form/RoleForm.svelte';
	import Tabs from '$components/layout/tabs/Tabs.svelte';
	import RoleMembers from '$components/data-display/role-members/RoleMembers.svelte';
	import type { Page } from '$lib/shared/utils/pagination.util';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';
	import { errorMessage } from '$lib/client/api';
	import {
		LINKED_PERMISSIONS,
		ROLE_PERMISSIONS,
		dependentsOf
	} from '$lib/shared/registries/role-permissions.registry';
	import type { RoleDetails } from '$lib/shared/schemas/roles.schema';
	import type { Role, RoleMember, RoleMemberQuery } from '$lib/shared/types/roles.types';

	interface Props {
		roles?: Role[];
		canCreate?: boolean;
		/** Switches the user may turn on; all of them when left out. */
		grantable?: string[];
		onCreate: () => Promise<Role>;
		onUpdate: (roleId: string, values: RoleDetails) => Promise<void>;
		onDelete: (roleId: string) => Promise<void>;
		onReorder: (roleIds: string[]) => Promise<void>;
		onSetPermission: (roleId: string, key: string, enabled: boolean) => Promise<void>;
		onLoadMembers: (roleId: string, query: RoleMemberQuery) => Promise<Page<RoleMember>>;
		memberHref: (member: { member_id: string }) => string;
		onRemoveMember: (roleId: string, member: { member_id: string }) => Promise<void>;
	}

	const {
		roles = [],
		canCreate = true,
		grantable = Object.keys(ROLE_PERMISSIONS),
		onCreate,
		onUpdate,
		onDelete,
		onReorder,
		onSetPermission,
		onLoadMembers,
		memberHref,
		onRemoveMember
	}: Props = $props();

	/** The role to open: the top one the user made, else the admin role. */
	function firstChoice(list: Role[]) {
		const own = list.find((role) => role.editable && !role.system_key);
		return (own ?? list.find((role) => role.system_key))?.id ?? null;
	}

	let selectedId = $state<string | null>(untrack(() => firstChoice(roles)));
	/** The roles as shown: `roles`, with what has been changed since. */
	let draft = $derived([...roles]);
	/** A role the user may change, or a built-in one, which anyone here may look at. */
	const viewable = (role: Role | undefined) => !!role && (role.editable || !!role.system_key);
	const selected = $derived(draft.find((role) => role.id === selectedId && viewable(role)));
	const builtIn = $derived(draft.filter((role) => role.system_key));
	const custom = $derived(draft.filter((role) => !role.system_key));
	// Roles the user cannot change sit above the ones they can, and never move.
	const lockedRoles = $derived(custom.filter((role) => !role.editable));
	const movableIds = $derived(custom.filter((role) => role.editable).map((role) => role.id));
	const lockedSwitches = $derived(
		Object.keys(ROLE_PERMISSIONS).filter(
			(key) =>
				selected?.system_key || (!grantable.includes(key) && !selected?.permissions.includes(key))
		)
	);

	function change(id: string, update: (role: Role) => Partial<Role>) {
		draft = draft.map((role) => (role.id === id ? { ...role, ...update(role) } : role));
	}

	async function reorder(movedIds: string[]) {
		const ids = [...lockedRoles.map((role) => role.id), ...movedIds];
		try {
			await onReorder(ids);
		} catch (e) {
			toast.error(errorMessage(e));
			// The list puts the old order back.
			throw e;
		}
		const moved = ids.flatMap((id) => draft.find((role) => role.id === id) ?? []);
		draft = [...builtIn, ...moved.map((role, i) => ({ ...role, weight: i + 1 }))];
	}

	let tab = $state('permissions');
	// The members tab is only for those who may view members.
	const tabs = $derived([
		{ id: 'permissions', label: 'Permissions' },
		...(grantable.includes('member.read') ? [{ id: 'members', label: 'Members' }] : [])
	]);

	/** The role just added, whose name field takes focus. */
	let newId = $state<string | null>(null);
	let adding = $state(false);

	async function addRole() {
		adding = true;
		try {
			const role = await onCreate();
			draft = [...draft, role];
			selectedId = role.id;
			newId = role.id;
			tab = 'permissions';
		} catch (e) {
			toast.error(errorMessage(e));
		} finally {
			adding = false;
		}
	}

	/** `roleId:key` for each switch being saved. */
	let saving = $state<string[]>([]);
	const pending = $derived(
		saving.filter((s) => s.startsWith(`${selectedId}:`)).map((s) => s.slice(s.indexOf(':') + 1))
	);

	/** Shows the switch as pressed at once, and puts it back if the server refuses. */
	async function setPermission(roleId: string, key: string, enabled: boolean) {
		const entry = `${roleId}:${key}`;
		if (saving.includes(entry)) return;

		const linked = [key, ...(LINKED_PERMISSIONS[key] ?? [])];
		const touched = enabled ? linked : linked.flatMap((k) => [k, ...dependentsOf(k)]);
		const before = draft.find((role) => role.id === roleId)?.permissions ?? [];
		const changed = touched.filter((k) => before.includes(k) !== enabled);
		const apply = (keys: string[], on: boolean) =>
			change(roleId, (role) => ({
				permissions: on
					? [...new Set([...role.permissions, ...keys])]
					: role.permissions.filter((k) => !keys.includes(k))
			}));

		saving = [...saving, entry];
		apply(changed, enabled);
		try {
			await onSetPermission(roleId, key, enabled);
		} catch (e) {
			apply(changed, !enabled);
			toast.error(errorMessage(e));
		} finally {
			saving = saving.filter((s) => s !== entry);
		}
	}

	let confirmingDelete = $state(false);
	let deleting = $state(false);

	async function deleteSelected() {
		if (!selected) return;
		const { id } = selected;
		deleting = true;
		try {
			await onDelete(id);
			draft = draft.filter((role) => role.id !== id);
			selectedId = firstChoice(draft);
			newId = null;
			confirmingDelete = false;
		} catch (e) {
			toast.error(errorMessage(e));
		} finally {
			deleting = false;
		}
	}

	const byId = (id: string) => draft.find((role) => role.id === id);
	const nameOf = (id: string) => byId(id)?.name.trim() || 'Untitled role';
</script>

{#snippet roleButton(id: string)}
	<Button
		type="button"
		variant={selectedId === id ? 'primary' : 'ghost'}
		size="sm"
		class="w-full justify-start"
		aria-pressed={selectedId === id}
		disabled={!viewable(byId(id))}
		onclick={() => {
			selectedId = id;
			newId = null;
		}}
	>
		<span class="truncate">{nameOf(id)}</span>
		{#if !byId(id)?.editable}
			<span class="ml-auto flex shrink-0" role="img" aria-label="View only" title="View only">
				<LockSimpleIcon />
			</span>
		{/if}
	</Button>
{/snippet}

<div class="flex gap-6">
	<div class="sticky top-0 max-h-screen w-64 shrink-0 self-start overflow-y-auto pt-4 select-none">
		<div>
			<div class="flex items-center justify-between pl-3">
				<h4>Roles</h4>
				{#if canCreate}
					<Button
						type="button"
						size="sm"
						variant="ghost"
						iconOnly={true}
						aria-label="Add role"
						onclick={addRole}
						loading={adding}
					>
						<PlusIcon />
					</Button>
				{/if}
			</div>

			<div class="flex flex-col gap-1">
				{#each [...builtIn, ...lockedRoles] as role (role.id)}
					{@render roleButton(role.id)}
				{/each}
				<ReorderList
					ids={movableIds}
					onReorder={reorder}
					axis="y"
					class="flex flex-col gap-1"
					itemClass={() => 'cursor-grab select-none'}
				>
					{#snippet item(id)}
						{@render roleButton(id)}
					{/snippet}
				</ReorderList>
			</div>
		</div>
	</div>

	<!-- Edit Role Pane -->
	<div class="flex-1 pt-4">
		{#if selected}
			<Tabs
				{tabs}
				active={tab}
				label="Role sections"
				onSelect={(id) => (tab = id)}
				class="my-3 mb-6"
			/>
			{#key selected.id}
				<!-- Hidden rather than removed, so the form keeps what is in it. -->
				<div class:hidden={tab !== 'permissions'}>
					<RoleForm
						initialValues={selected}
						permissions={selected.permissions}
						{pending}
						readOnly={!selected.editable}
						locked={lockedSwitches}
						note={selected.system_key
							? 'The Administrator role always has every permission.'
							: undefined}
						focusName={selected.id === newId}
						onChange={(values) => change(selected.id, () => values)}
						onSave={(values) => onUpdate(selected.id, values)}
						onToggle={(key, enabled) => setPermission(selected.id, key, enabled)}
						onDelete={selected.deletable ? () => (confirmingDelete = true) : undefined}
					/>
				</div>
				{#if tab === 'members'}
					<RoleMembers
						load={(query) => onLoadMembers(selected.id, query)}
						{memberHref}
						onRemove={(member) => onRemoveMember(selected.id, member)}
					/>
				{/if}
			{/key}
		{/if}
	</div>
</div>

<ConfirmDialog
	open={confirmingDelete}
	title="Are you sure?"
	description="This role and its permissions will be removed. This cannot be undone."
	confirmLabel="Delete Role"
	destructive
	loading={deleting}
	onConfirm={deleteSelected}
	onCancel={() => (confirmingDelete = false)}
/>
