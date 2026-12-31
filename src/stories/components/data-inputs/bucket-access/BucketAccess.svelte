<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { Dialog } from 'bits-ui';
	import { LockSimpleIcon, PlusIcon, TrashIcon, XIcon } from 'phosphor-svelte';
	import Avatar from '$components/data-display/avatar/Avatar.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';
	import TextInput from '$components/data-inputs/text-input/TextInput.svelte';
	import PermissionRow from '$components/data-inputs/permission-row/PermissionRow.svelte';
	import PermissionGroup from '$components/layout/permission-group/PermissionGroup.svelte';
	import PermissionSection from '$components/layout/permission-section/PermissionSection.svelte';
	import { errorMessage } from '$lib/client/api';
	import {
		BUCKET_PERMISSIONS,
		ROLE_PERMISSIONS
	} from '$lib/shared/registries/role-permissions.registry';
	import type { BucketAccessEntry, BucketGrantee } from '$lib/shared/types/bucket-access.types';
	import type { PermissionState } from '$lib/shared/types/roles.types';

	interface Props {
		/** Every role and member: those listed, and those who can be added. */
		entries: BucketAccessEntry[];
		/** Permissions the user may not allow, because they do not hold them here. */
		noAllow?: string[];
		/** Saves one choice. Reject with a message fit to show the user. */
		onSetPermission: (grantee: BucketGrantee, key: string, state: PermissionState) => Promise<void>;
		/** Drops everything the bucket sets for them. */
		onRemove: (grantee: BucketGrantee) => Promise<void>;
	}

	const { entries, noAllow = [], onSetPermission, onRemove }: Props = $props();

	const idOf = (entry: BucketGrantee) => `${entry.type}:${entry.id}`;

	/** Added from the list, with nothing set for them yet. */
	let added = $state<string[]>([]);
	let chosen = $state<string | null>(null);
	let adding = $state(false);
	let query = $state('');
	let busy = $state(false);

	const listed = $derived(entries.filter((e) => e.listed || added.includes(idOf(e))));
	const selected = $derived(listed.find((e) => idOf(e) === chosen) ?? listed[0]);

	/** Members can run to hundreds, so only the first matches are drawn. */
	const SHOWN = 50;
	/** Those who can be added and match the search, by name or email. */
	const matches = $derived.by(() => {
		const text = query.trim().toLowerCase();
		return entries.filter(
			(e) =>
				e.editable &&
				!listed.includes(e) &&
				(!text || `${e.name} ${e.email ?? ''}`.toLowerCase().includes(text))
		);
	});
	const matchingRoles = $derived(matches.filter((e) => e.type === 'role'));
	const matchingMembers = $derived(matches.filter((e) => e.type === 'user'));

	const sections = [
		{ type: 'bucket', title: 'Bucket' },
		{ type: 'list', title: 'Lists' },
		{ type: 'turf', title: 'Turfs' },
		{ type: 'survey', title: 'Surveys' },
		{ type: 'script', title: 'Scripts' }
	];
	const verbs: Record<string, string> = {
		create: 'Create',
		read: 'View',
		update: 'Edit',
		delete: 'Delete',
		print: 'Print'
	};

	/** Edit and Delete show as denied while View is, since policies.toml denies them then. */
	function valueOf(entry: BucketAccessEntry, key: string): PermissionState {
		const { requires } = ROLE_PERMISSIONS[key];
		if (requires && entry.denied.includes(requires)) return 'deny';
		if (entry.permissions.includes(key)) return 'allow';
		return entry.denied.includes(key) ? 'deny' : 'inherit';
	}

	/** What Inherit comes to. A member's also depends on their roles, which this cannot show. */
	function inheritsNote(entry: BucketAccessEntry, key: string): string | undefined {
		if (valueOf(entry, key) !== 'inherit') return undefined;
		if (entry.inherited.includes(key)) return 'Allowed across the organization';
		return entry.type === 'role' ? 'Not allowed across the organization' : 'Follows their roles';
	}

	function isDisabled(entry: BucketAccessEntry, key: string): boolean {
		const { requires } = ROLE_PERMISSIONS[key];
		return busy || !entry.editable || (!!requires && entry.denied.includes(requires));
	}

	async function run(save: () => Promise<void>) {
		busy = true;
		try {
			await save();
		} catch (e) {
			toast.error(errorMessage(e));
		} finally {
			busy = false;
		}
	}

	function openAdd() {
		query = '';
		adding = true;
	}

	function add(entry: BucketAccessEntry) {
		added = [...added, idOf(entry)];
		chosen = idOf(entry);
		adding = false;
	}

	/**
	 * Only those here because of this bucket can be taken off the list: anyone
	 * allowed something across the organization would still belong on it.
	 */
	const removable = (entry: BucketAccessEntry) =>
		entry.editable && entry.system_key !== 'admin' && !entry.inherited.length;

	/** Who the confirmation is asking about. */
	let removing = $state<BucketAccessEntry | null>(null);

	/** Clears what the bucket sets for them. What they may do across the organization stays. */
	async function remove(entry: BucketAccessEntry) {
		await run(async () => {
			if (entry.permissions.length || entry.denied.length) {
				await onRemove({ type: entry.type, id: entry.id });
			}
			added = added.filter((id) => id !== idOf(entry));
			if (chosen === idOf(entry)) chosen = null;
		});
		removing = null;
	}
</script>

<div class="flex gap-6">
	<div class="flex w-64 shrink-0 flex-col gap-4">
		<Button type="button" variant="ghost" size="sm" class="justify-start" onclick={openAdd}>
			<PlusIcon />
			Add Role or Member
		</Button>

		{#each ['role', 'user'] as const as type (type)}
			{@const shown = listed.filter((e) => e.type === type)}
			{#if shown.length}
				<div class="flex flex-col gap-1">
					<h4 class="pl-3">{type === 'role' ? 'Roles' : 'Members'}</h4>
					{#each shown as entry (idOf(entry))}
						<div class="flex items-center gap-1">
							<Button
								type="button"
								variant={selected === entry ? 'primary' : 'ghost'}
								size="sm"
								class="min-w-0 flex-1 justify-start"
								aria-pressed={selected === entry}
								onclick={() => (chosen = idOf(entry))}
							>
								<span class="truncate">{entry.name}</span>
								{#if !entry.editable}
									<span class="ml-auto flex shrink-0" role="img" aria-label="View only">
										<LockSimpleIcon />
									</span>
								{/if}
							</Button>
							{#if removable(entry)}
								<Button
									type="button"
									variant="ghost"
									size="sm"
									iconOnly={true}
									aria-label="Remove {entry.name} from bucket"
									disabled={busy}
									onclick={() => (removing = entry)}
								>
									<TrashIcon />
								</Button>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		{/each}
	</div>

	{#if selected}
		<div class="flex max-w-2xl flex-1 flex-col gap-6">
			<div>
				<h3>{selected.name}</h3>
				<p class="text-sm text-on-surface-subtle">
					{selected.system_key === 'admin'
						? 'Administrators can always do everything.'
						: 'Inherit leaves a permission as it is across the organization.'}
				</p>
			</div>

			{#each sections as section (section.type)}
				<PermissionSection title={section.title}>
					<PermissionGroup>
						{#each BUCKET_PERMISSIONS.filter((k) => ROLE_PERMISSIONS[k].type === section.type) as key (key)}
							<PermissionRow
								label={`${verbs[key.split('.')[1]]} ${section.title}`}
								description={inheritsNote(selected, key)}
								sub={!!ROLE_PERMISSIONS[key].requires}
								value={selected.system_key === 'admin' ? 'allow' : valueOf(selected, key)}
								disabled={isDisabled(selected, key)}
								noAllow={noAllow.includes(key)}
								onChange={(state) =>
									run(() => onSetPermission({ type: selected.type, id: selected.id }, key, state))}
							/>
						{/each}
					</PermissionGroup>
				</PermissionSection>
			{/each}
		</div>
	{/if}
</div>

{#snippet choice(entry: BucketAccessEntry)}
	<li>
		<button
			type="button"
			class="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-surface-container focus-visible:outline-2"
			onclick={() => add(entry)}
		>
			{#if entry.type === 'user'}
				<span aria-hidden="true"><Avatar username={entry.name} size="sm" /></span>
			{/if}
			<span class="flex min-w-0 flex-col">
				<span class="truncate text-sm font-medium text-on-surface">{entry.name}</span>
				{#if entry.email}
					<span class="truncate text-xs text-on-surface-subtle">{entry.email}</span>
				{/if}
			</span>
		</button>
	</li>
{/snippet}

<ConfirmDialog
	open={!!removing}
	title="Remove from this bucket?"
	description="The permissions this bucket sets for {removing?.name} will be cleared. Their organization-wide permissions stay as they are."
	confirmLabel="Remove"
	destructive
	loading={busy}
	onConfirm={() => removing && remove(removing)}
	onCancel={() => (removing = null)}
/>

<Dialog.Root bind:open={adding}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
		<Dialog.Content
			class="fixed left-1/2 top-1/2 z-50 flex max-h-[min(36rem,80vh)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl bg-surface p-6 shadow-lg"
		>
			<div class="flex items-center justify-between">
				<Dialog.Title class="text-lg font-semibold text-on-surface">
					Add Role or Member
				</Dialog.Title>
				<Dialog.Close class="cursor-pointer rounded-sm p-1" aria-label="Close">
					<XIcon />
				</Dialog.Close>
			</div>

			<TextInput
				type="search"
				placeholder="Search by name or email"
				aria-label="Search roles and members"
				bind:value={query}
			/>

			<div class="flex min-h-48 flex-1 flex-col gap-4 overflow-y-auto">
				{#if matchingRoles.length}
					<div>
						<h5 class="px-2 text-sm font-bold text-on-surface-subtle">Roles</h5>
						<ul>
							{#each matchingRoles as entry (idOf(entry))}
								{@render choice(entry)}
							{/each}
						</ul>
					</div>
				{/if}
				{#if matchingMembers.length}
					<div>
						<h5 class="px-2 text-sm font-bold text-on-surface-subtle">Members</h5>
						<ul>
							{#each matchingMembers.slice(0, SHOWN) as entry (idOf(entry))}
								{@render choice(entry)}
							{/each}
						</ul>
						{#if matchingMembers.length > SHOWN}
							<p class="px-2 pt-1 text-xs text-on-surface-subtle">
								{(matchingMembers.length - SHOWN).toLocaleString()} more. Search to narrow the list.
							</p>
						{/if}
					</div>
				{/if}
				{#if !matches.length}
					<p class="px-2 text-sm text-on-surface-subtle">
						{query.trim() ? 'No one matches that search.' : 'There is no one left to add.'}
					</p>
				{/if}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
