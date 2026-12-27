<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '$components/actions/button/Button.svelte';
	import { PlusIcon } from 'phosphor-svelte';
	import ReorderList from '$components/layout/reorder-list/ReorderList.svelte';
	import RoleForm, { type RoleValues } from '$components/data-inputs/role-form/RoleForm.svelte';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';

	interface Role {
		id: string;
		name: string;
		description: string;
		/** Rank: the lower the number, the higher the role. */
		weight: number;
		access?: RoleValues['access'];
		map?: RoleValues['map'];
		members?: RoleValues['members'];
		listPdf?: boolean;
	}

	interface Props {
		roles?: Role[];
	}

	const { roles = [] }: Props = $props();

	const adminRole: Role = {
		id: 'admin',
		name: 'Administrator',
		description: 'Full access to the organization.',
		weight: 0
	};

	// The top role that can be edited; Administrator cannot.
	let selectedId = $state<string | null>(
		untrack(() => roles.toSorted((a, b) => a.weight - b.weight)[0]?.id ?? null)
	);
	// Edits and reordering are not saved yet; new `roles` replace them.
	let draft = $derived([adminRole, ...roles].toSorted((a, b) => a.weight - b.weight));
	const selected = $derived(draft.find((role) => role.id === selectedId));
	const movableIds = $derived(
		draft.filter((role) => role.id !== adminRole.id).map((role) => role.id)
	);

	function updateRole(id: string, changes: Partial<Role>) {
		draft = draft.map((role) => (role.id === id ? { ...role, ...changes } : role));
	}

	function reorder(ids: string[]) {
		draft = draft
			.map((role) =>
				role.id === adminRole.id ? role : { ...role, weight: ids.indexOf(role.id) + 1 }
			)
			.toSorted((a, b) => a.weight - b.weight);
	}

	/** The role just added, whose name field takes focus. */
	let newId = $state<string | null>(null);
	let added = 0;

	function addRole() {
		const id = `new-${++added}`;
		const weight = Math.max(...draft.map((role) => role.weight)) + 1;
		draft = [...draft, { id, name: '', description: '', weight }];
		selectedId = id;
		newId = id;
	}

	let confirmingDelete = $state(false);

	function deleteRole(id: string) {
		draft = draft.filter((role) => role.id !== id);
		selectedId = draft.find((role) => role.id !== adminRole.id)?.id ?? null;
		newId = null;
	}

	function nameOf(id: string) {
		return draft.find((role) => role.id === id)?.name.trim() || 'Untitled role';
	}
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
				>
					<PlusIcon />
				</Button>
			</div>

			<div class="flex flex-col gap-1">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					class="w-full justify-start"
					disabled={true}
					aria-pressed={selectedId === adminRole.id}
					onclick={() => (selectedId = adminRole.id)}
				>
					{nameOf(adminRole.id)}
				</Button>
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
					focusName={selected.id === newId}
					onChange={(values) => updateRole(selected.id, values)}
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
	onConfirm={() => {
		if (selected) deleteRole(selected.id);
		confirmingDelete = false;
	}}
	onCancel={() => (confirmingDelete = false)}
/>
