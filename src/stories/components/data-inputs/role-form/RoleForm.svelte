<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Form } from '$lib/client/formstorm/form.svelte';
	import FormField from '$components/data-inputs/form-field/FormField.svelte';
	import TextInput from '$components/data-inputs/text-input/TextInput.svelte';
	import Textarea from '$components/data-inputs/textarea/Textarea.svelte';
	import Separator from '$components/layout/fragments/separator/Separator.svelte';
	import PermissionRow from '$components/data-inputs/permission-row/PermissionRow.svelte';
	import PermissionGroup from '$components/layout/permission-group/PermissionGroup.svelte';
	import PermissionSection from '$components/layout/permission-section/PermissionSection.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import type { PermissionState } from '$lib/shared/types/roles.types';
	import { roleDetailsSchema, type RoleDetails } from '$lib/shared/schemas/roles.schema';
	import { ROLE_PERMISSIONS, dependentsOf } from '$lib/shared/registries/role-permissions.registry';

	interface Props {
		/** Values the fields start with. Remount (`{#key}`) to show another role. */
		initialValues?: Partial<RoleDetails>;
		/** What is set to Allow, as ROLE_PERMISSIONS keys. */
		permissions?: string[];
		/** What is set to Deny. */
		denied?: string[];
		/** Permissions the user may not allow, because they do not hold them. */
		noAllow?: string[];
		/** Switches still being saved, which cannot be pressed again. */
		pending?: string[];
		/** Shows the role without letting the name or description be typed in. */
		readOnly?: boolean;
		/** Switches the user may not press. */
		locked?: string[];
		/** Why switches are locked, shown above them. */
		note?: string;
		/** Called on every keystroke. */
		onChange?: (values: RoleDetails) => void;
		/** Called when a field is left with a new, valid value. A rejection is shown in the form. */
		onSave?: (values: RoleDetails) => Promise<void>;
		onToggle?: (key: string, state: PermissionState) => void;
		/** Focuses the name field when the form appears. */
		focusName?: boolean;
		/** Adds the delete section, and is called when its button is pressed. */
		onDelete?: () => void;
	}

	const {
		initialValues,
		permissions = [],
		denied = [],
		noAllow = [],
		pending = [],
		readOnly = false,
		locked = [],
		note,
		onChange,
		onSave,
		onToggle,
		focusName = false,
		onDelete
	}: Props = $props();

	const start = untrack(() => ({
		name: initialValues?.name ?? '',
		description: initialValues?.description ?? ''
	}));
	let saved = JSON.stringify(start);

	const form = new Form(
		roleDetailsSchema,
		async (values) => {
			const next = JSON.stringify(values);
			if (next === saved) return;
			await onSave?.(values);
			saved = next;
		},
		start
	);

	/** Edit and Delete show as denied while View is, since policies.toml denies them then. */
	function valueOf(key: string): PermissionState {
		const { requires } = ROLE_PERMISSIONS[key];
		if (requires && denied.includes(requires)) return 'deny';
		return permissions.includes(key) ? 'allow' : denied.includes(key) ? 'deny' : 'inherit';
	}

	/** A row waits for itself, the one it needs, and the ones that need it. */
	function isDisabled(key: string): boolean {
		const { requires } = ROLE_PERMISSIONS[key];
		if (locked.includes(key)) return true;
		if (requires && denied.includes(requires)) return true;
		return [key, requires, ...dependentsOf(key)].some((k) => k && pending.includes(k));
	}

	const resources = [
		{ type: 'bucket', label: 'Bucket', plural: 'buckets' },
		{ type: 'contact', label: 'Contact', plural: 'contacts' },
		{ type: 'contact_schema', label: 'Contact Schema', plural: 'contact schemas' },
		{ type: 'list', label: 'List', plural: 'lists' },
		{ type: 'turf', label: 'Turf', plural: 'turfs' },
		{ type: 'survey', label: 'Survey', plural: 'surveys' },
		{ type: 'script', label: 'Script', plural: 'scripts' }
	] as const;

	// Everything from here on in `resources` lives inside a bucket.
	const bucketStart = resources.findIndex((resource) => resource.type === 'list');

	let formElement: HTMLFormElement;

	onMount(() => {
		if (focusName) formElement.querySelector('input')?.focus();
	});
</script>

{#snippet permission(key: string, label: string, description?: string)}
	<PermissionRow
		{label}
		{description}
		sub={!!ROLE_PERMISSIONS[key].requires}
		value={valueOf(key)}
		disabled={isDisabled(key)}
		noAllow={noAllow.includes(key)}
		onChange={(state) => onToggle?.(key, state)}
	/>
{/snippet}

{#snippet resourceGroup({ type, label, plural }: (typeof resources)[number])}
	<PermissionGroup>
		{@render permission(
			`${type}.create`,
			`Create New ${label}s`,
			`Allows user to create ${plural} and view the ones they created`
		)}
		{@render permission(`${type}.read`, `View Any ${label}`, `Allows user to view all ${plural}`)}
		{@render permission(`${type}.update`, `Edit Any ${label}`)}
		{@render permission(`${type}.delete`, `Delete Any ${label}`)}
		{#if type === 'list'}
			{@render permission(
				'list.print',
				'Generate Printable Walk Lists',
				'Allows user to generate printable walk lists'
			)}
		{/if}
	</PermissionGroup>
{/snippet}

<form
	bind:this={formElement}
	class="flex flex-col gap-4"
	oninput={() => onChange?.({ ...form.values })}
	onfocusout={() => form.submit()}
	onsubmit={(e) => {
		e.preventDefault();
		form.submit();
	}}
>
	<fieldset disabled={readOnly} class="contents">
		<FormField
			label="Role Name"
			errors={form.touched.name ? (form.errors.name ?? []) : []}
			dirty={form.dirty}
		>
			<TextInput bind:value={form.values.name} onfocusout={() => form.touch('name')} />
		</FormField>

		<FormField label="Role Description">
			<Textarea bind:value={form.values.description} rows={4} />
		</FormField>
	</fieldset>

	{#if form.errorMessage}
		<p role="alert" class="text-sm text-error">{form.errorMessage}</p>
	{/if}

	<Separator label="Resource Access" />

	{#if note}
		<p class="text-sm text-on-surface-subtle">{note}</p>
	{/if}

	<div class="flex flex-col gap-8">
		<PermissionSection title="Buckets">
			{@render resourceGroup(resources[0])}
			<PermissionSection title="Inside Buckets" description="These settings apply to all buckets.">
				{#each resources.slice(bucketStart) as resource (resource.type)}
					<div class="flex flex-col gap-2">
						<h6 class="text-sm font-bold">{resource.label}s</h6>
						{@render resourceGroup(resource)}
					</div>
				{/each}
			</PermissionSection>
		</PermissionSection>

		<PermissionSection title="Contacts">
			{#each resources.slice(1, bucketStart) as resource (resource.type)}
				{@render resourceGroup(resource)}
			{/each}
		</PermissionSection>

		<PermissionSection title="Map">
			<PermissionGroup>
				{@render permission(
					'map_editor.read',
					'Access Map Editor',
					'Allows user to open the map editor'
				)}
				{@render permission(
					'map_layer.manage',
					'Manage Map Layers',
					'Allows user to create, edit, and delete map layers'
				)}
			</PermissionGroup>
		</PermissionSection>
	</div>

	<PermissionSection main title="Organization">
		<PermissionGroup>
			{@render permission(
				'member.read',
				'View Members',
				'Allows user to view organization members'
			)}
			{@render permission('member.delete', 'Kick Members')}
		</PermissionGroup>
		<PermissionGroup>
			{@render permission(
				'invite_link.manage',
				'Manage Organization Invites',
				'Allows user to create and delete organization invites'
			)}
			{@render permission(
				'invite_link.update',
				'Manage Public Slug Invite',
				'Allows user to enable and disable the public slug invite'
			)}
		</PermissionGroup>
		<PermissionGroup>
			{@render permission(
				'role.manage',
				'Manage Roles',
				'Allows user to create, edit, delete, and assign roles'
			)}
		</PermissionGroup>
	</PermissionSection>

	{#if onDelete}
		<div class="flex flex-col gap-3">
			<Separator label="Danger Zone" />
			<div>
				<Button type="button" variant="destructive" onclick={onDelete}>Delete Role</Button>
			</div>
		</div>
	{/if}
</form>
