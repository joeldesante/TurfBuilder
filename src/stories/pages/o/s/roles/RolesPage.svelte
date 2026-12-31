<script lang="ts">
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import Button from '$components/actions/button/Button.svelte';
	import { PlusIcon } from 'phosphor-svelte';
	import ReorderList from '$components/layout/reorder-list/ReorderList.svelte';
	import RoleForm from '$components/data-inputs/role-form/RoleForm.svelte';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';
	import { errorMessage } from '$lib/client/api';
	import {
		LINKED_PERMISSIONS,
		dependentsOf
	} from '$lib/shared/registries/role-permissions.registry';
	import type { RoleDetails } from '$lib/shared/schemas/roles.schema';
	import type { Role } from '$lib/shared/types/roles.types';

	interface Props {
		roles?: Role[];
		onCreate: () => Promise<Role>;
		onUpdate: (roleId: string, values: RoleDetails) => Promise<void>;
		onDelete: (roleId: string) => Promise<void>;
		onReorder: (roleIds: string[]) => Promise<void>;
		onSetPermission: (roleId: string, key: string, enabled: boolean) => Promise<void>;
	}

	const { roles = [], onCreate, onUpdate, onDelete, onReorder, onSetPermission }: Props = $props();

	let selectedId = $state<string | null>(
		untrack(() => roles.find((role) => role.editable)?.id ?? null)
	);
	/** The roles as shown: `roles`, with what has been changed since. */
	let draft = $derived([...roles]);
	const selected = $derived(draft.find((role) => role.id === selectedId && role.editable));
	const builtIn = $derived(draft.filter((role) => role.system_key));
	const movableIds = $derived(draft.filter((role) => !role.system_key).map((role) => role.id));

	function change(id: string, update: (role: Role) => Partial<Role>) {
		draft = draft.map((role) => (role.id === id ? { ...role, ...update(role) } : role));
	}

	async function reorder(ids: string[]) {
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
			selectedId = draft.find((role) => role.editable)?.id ?? null;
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

<div class="flex gap-6">
	<div class="sticky top-0 max-h-screen w-64 shrink-0 self-start overflow-y-auto pt-4 select-none">
		<div>
			<div class="flex items-center justify-between pl-3">
				<h4>Roles</h4>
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
			</div>

			<div class="flex flex-col gap-1">
				{#each builtIn as role (role.id)}
					<Button type="button" variant="ghost" size="sm" class="w-full justify-start" disabled>
						{role.name}
					</Button>
				{/each}
				<ReorderList
					ids={movableIds}
					onReorder={reorder}
					axis="y"
					class="flex flex-col gap-1"
					itemClass={() => 'cursor-grab select-none'}
				>
					{#snippet item(id)}
						<Button
							type="button"
							variant={selectedId === id ? 'primary' : 'ghost'}
							size="sm"
							class="w-full justify-start"
							aria-pressed={selectedId === id}
							disabled={!byId(id)?.editable}
							onclick={() => {
								selectedId = id;
								newId = null;
							}}
						>
							{nameOf(id)}
						</Button>
					{/snippet}
				</ReorderList>
			</div>
		</div>
	</div>

	<!-- Edit Role Pane -->
	<div class="flex-1 pt-4">
		{#if selected}
			<h4>Edit Role - {nameOf(selected.id)}</h4>
			{#key selected.id}
				<RoleForm
					initialValues={selected}
					permissions={selected.permissions}
					{pending}
					focusName={selected.id === newId}
					onChange={(values) => change(selected.id, () => values)}
					onSave={(values) => onUpdate(selected.id, values)}
					onToggle={(key, enabled) => setPermission(selected.id, key, enabled)}
					onDelete={() => (confirmingDelete = true)}
				/>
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
