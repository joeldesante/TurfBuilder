<script module lang="ts">
	/**
	 * What a role may do with one resource. `read`, `update` and `delete` cover all of it,
	 * so the last two need `read`. `create` stands alone: a creator can see what they made.
	 */
	export interface Access {
		read: boolean;
		create: boolean;
		update: boolean;
		delete: boolean;
	}

	export type Resource =
		| 'buckets'
		| 'contacts'
		| 'schemas'
		| 'lists'
		| 'turfs'
		| 'surveys'
		| 'scripts';

	export interface MapAccess {
		editor: boolean;
		layers: boolean;
	}

	export interface MemberAccess {
		view: boolean;
		/** Needs `view`. */
		kick: boolean;
		invites: boolean;
		/** Needs `invites`. */
		slugInvite: boolean;
		roles: boolean;
	}

	export interface RoleValues {
		name: string;
		description: string;
		access: Record<Resource, Access>;
		map: MapAccess;
		members: MemberAccess;
		listPdf: boolean;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { z } from 'zod';
	import { Form } from '$lib/client/formstorm/form.svelte';
	import FormField from '$components/data-inputs/form-field/FormField.svelte';
	import TextInput from '$components/data-inputs/text-input/TextInput.svelte';
	import Textarea from '$components/data-inputs/textarea/Textarea.svelte';
	import Separator from '$components/layout/fragments/separator/Separator.svelte';
	import PermissionRow from '$components/data-inputs/permission-row/PermissionRow.svelte';
	import PermissionGroup from '$components/layout/permission-group/PermissionGroup.svelte';
	import PermissionSection from '$components/layout/permission-section/PermissionSection.svelte';
	import Button from '$components/actions/button/Button.svelte';

	interface Props {
		/** Values the fields start with. Remount (`{#key}`) to show another role. */
		initialValues?: Partial<RoleValues>;
		/** Called with every field whenever one changes. */
		onChange?: (values: RoleValues) => void;
		/** Focuses the name field when the form appears. */
		focusName?: boolean;
		/** Adds the delete section, and is called when its button is pressed. */
		onDelete?: () => void;
	}

	const { initialValues, onChange, focusName = false, onDelete }: Props = $props();

	const accessSchema = z.object({
		read: z.boolean(),
		create: z.boolean(),
		update: z.boolean(),
		delete: z.boolean()
	});

	const schema = z.object({
		name: z.string().trim().min(1, 'Enter a role name.'),
		description: z.string(),
		access: z.object({
			buckets: accessSchema,
			contacts: accessSchema,
			schemas: accessSchema,
			lists: accessSchema,
			turfs: accessSchema,
			surveys: accessSchema,
			scripts: accessSchema
		}),
		listPdf: z.boolean(),
		map: z.object({ editor: z.boolean(), layers: z.boolean() }),
		members: z.object({
			view: z.boolean(),
			kick: z.boolean(),
			invites: z.boolean(),
			slugInvite: z.boolean(),
			roles: z.boolean()
		})
	});

	const resources = [
		{
			key: 'buckets',
			label: 'Bucket',
			plural: 'buckets',
			noun: 'all buckets',
			viewLabel: 'View Any Bucket'
		},
		{
			key: 'contacts',
			label: 'Contact',
			plural: 'contacts',
			noun: 'all contacts',
			viewLabel: 'View Any Contact'
		},
		{
			key: 'schemas',
			label: 'Contact Schema',
			plural: 'contact schemas',
			noun: 'all contact schemas',
			viewLabel: 'View Any Contact Schema'
		},
		{ key: 'lists', label: 'List', plural: 'lists', noun: 'all lists', viewLabel: 'View Any List' },
		{ key: 'turfs', label: 'Turf', plural: 'turfs', noun: 'all turfs', viewLabel: 'View Any Turf' },
		{
			key: 'surveys',
			label: 'Survey',
			plural: 'surveys',
			noun: 'all surveys',
			viewLabel: 'View Any Survey'
		},
		{
			key: 'scripts',
			label: 'Script',
			plural: 'scripts',
			noun: 'all scripts',
			viewLabel: 'View Any Script'
		}
	] as const;

	// Everything from here on in `resources` lives inside a bucket.
	const bucketStart = resources.findIndex((resource) => resource.key === 'lists');

	const mapOptions = [
		{
			key: 'editor',
			label: 'Access Map Editor',
			description: 'Allows user to open the map editor'
		},
		{
			key: 'layers',
			label: 'Manage Map Layers',
			description: 'Allows user to create, edit, and delete map layers'
		}
	] as const;

	const organizationOptions = [
		{
			key: 'invites',
			label: 'Manage Organization Invites',
			description: 'Allows user to create and delete organization invites'
		},
		{
			key: 'roles',
			label: 'Manage Roles',
			description: 'Allows user to create, edit, and delete roles'
		}
	] as const;

	function setMember(key: keyof MemberAccess, checked: boolean) {
		const members = form.values.members;
		members[key] = checked;
		if (key === 'view' && !checked) members.kick = false;
		if (key === 'invites' && !checked) members.slugInvite = false;
		emit();
	}

	const actions = [
		{ key: 'update', label: 'Edit Any' },
		{ key: 'delete', label: 'Delete Any' }
	] as const;

	function accessFor(resource: Resource): Access {
		return {
			read: false,
			create: false,
			update: false,
			delete: false,
			...initialValues?.access?.[resource]
		};
	}

	// Nothing saves a role yet, so submitting only validates.
	const form = new Form(schema, async () => {}, {
		name: initialValues?.name ?? '',
		description: initialValues?.description ?? '',
		access: {
			buckets: accessFor('buckets'),
			contacts: accessFor('contacts'),
			schemas: accessFor('schemas'),
			lists: accessFor('lists'),
			turfs: accessFor('turfs'),
			surveys: accessFor('surveys'),
			scripts: accessFor('scripts')
		},
		listPdf: initialValues?.listPdf ?? false,
		map: { editor: false, layers: false, ...initialValues?.map },
		members: {
			view: false,
			kick: false,
			invites: false,
			slugInvite: false,
			roles: false,
			...initialValues?.members
		}
	});

	function emit() {
		onChange?.($state.snapshot(form.values));
	}

	function setAccess(resource: Resource, action: keyof Access, checked: boolean) {
		const access = form.values.access[resource];
		access[action] = checked;
		if (action === 'read' && !checked) {
			access.update = access.delete = false;
		}
		emit();
	}

	let formElement: HTMLFormElement;

	onMount(() => {
		if (focusName) formElement.querySelector('input')?.focus();
	});
</script>

{#snippet resourceGroup({ key, label, plural, noun, viewLabel }: (typeof resources)[number])}
	<PermissionGroup>
		<PermissionRow
			label="Create New {label}s"
			description="Allows user to create {plural} and view the ones they created"
			checked={form.values.access[key].create}
			onCheckedChange={(checked) => setAccess(key, 'create', checked)}
		/>
		<PermissionRow
			label={viewLabel}
			description="Allows user to view {noun}"
			checked={form.values.access[key].read}
			onCheckedChange={(checked) => setAccess(key, 'read', checked)}
		/>
		{#each actions as action (action.key)}
			<PermissionRow
				sub
				label="{action.label} {label}"
				disabled={!form.values.access[key].read}
				checked={form.values.access[key][action.key]}
				onCheckedChange={(checked) => setAccess(key, action.key, checked)}
			/>
		{/each}
		{#if key === 'lists'}
			<PermissionRow
				label="Generate Printable Walk Lists"
				description="Allows user to generate printable walk lists"
				checked={form.values.listPdf}
				onCheckedChange={(checked) => {
					form.values.listPdf = checked;
					emit();
				}}
			/>
		{/if}
	</PermissionGroup>
{/snippet}

<form
	bind:this={formElement}
	class="flex flex-col gap-4"
	oninput={emit}
	onsubmit={(e) => {
		e.preventDefault();
		form.submit();
	}}
>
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

	<Separator label="Resource Access" />

	<div class="flex flex-col gap-8">
		<PermissionSection title="Buckets">
			{@render resourceGroup(resources[0])}
			<PermissionSection title="Inside Buckets" description="These settings apply to all buckets.">
				{#each resources.slice(bucketStart) as resource (resource.key)}
					<div class="flex flex-col gap-2">
						<h6 class="text-sm font-bold">{resource.label}s</h6>
						{@render resourceGroup(resource)}
					</div>
				{/each}
			</PermissionSection>
		</PermissionSection>

		<PermissionSection title="Contacts">
			{#each resources.slice(1, bucketStart) as resource (resource.key)}
				{@render resourceGroup(resource)}
			{/each}
		</PermissionSection>

		<PermissionSection title="Map">
			<PermissionGroup>
				{#each mapOptions as { key, label, description } (key)}
					<PermissionRow
						{label}
						{description}
						checked={form.values.map[key]}
						onCheckedChange={(checked) => {
							form.values.map[key] = checked;
							emit();
						}}
					/>
				{/each}
			</PermissionGroup>
		</PermissionSection>
	</div>

	<PermissionSection main title="Organization">
		<PermissionGroup>
			<PermissionRow
				label="View Members"
				description="Allows user to view organization members"
				checked={form.values.members.view}
				onCheckedChange={(checked) => setMember('view', checked)}
			/>
			<PermissionRow
				sub
				label="Kick Members"
				disabled={!form.values.members.view}
				checked={form.values.members.kick}
				onCheckedChange={(checked) => setMember('kick', checked)}
			/>
		</PermissionGroup>
		{#each organizationOptions as { key, label, description } (key)}
			<PermissionGroup>
				<PermissionRow
					{label}
					{description}
					checked={form.values.members[key]}
					onCheckedChange={(checked) => setMember(key, checked)}
				/>
				{#if key === 'invites'}
					<PermissionRow
						sub
						label="Manage Public Slug Invite"
						description="Allows user to enable and disable the public slug invite"
						disabled={!form.values.members.invites}
						checked={form.values.members.slugInvite}
						onCheckedChange={(checked) => setMember('slugInvite', checked)}
					/>
				{/if}
			</PermissionGroup>
		{/each}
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
