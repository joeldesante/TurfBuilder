<script lang="ts">
	import Avatar from '$components/data-display/avatar/Avatar.svelte';
	import Badge from '$components/data-display/badge/Badge.svelte';
	import StatTile from '$components/data-display/stat-tile/StatTile.svelte';
	import DataTable, {
		type DataTableColumn
	} from '$components/data-display/data-table/DataTable.svelte';
	import ActivityCalendar from '$components/data-display/charts/ActivityCalendar/ActivityCalendar.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import ConfirmDialog from '$components/feedback/confirm-dialog/ConfirmDialog.svelte';
	import DropdownMenu from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import type { RoleChoice } from '$lib/shared/types/roles.types';
	import PlusIcon from 'phosphor-svelte/lib/PlusIcon';
	import Tooltip from '$components/feedback/tooltip/Tooltip.svelte';
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon';
	import QuestionIcon from 'phosphor-svelte/lib/QuestionIcon';

	type Turf = { id: string; code: string; joined_at: Date };

	interface Props {
		member: {
			name: string;
			username: string | null;
			email: string;
			email_verified: boolean;
			image: string | null;
			two_factor_enabled: boolean;
			joined_at: Date;
			account_created_at: Date;
			/** Null when the viewer may not see roles. */
			roles: string[] | null;
			activity: { day: string; count: number }[];
			canvassing: {
				doorAttempts: number;
				contactsMade: number;
				locationSuggestions: number;
				editSuggestions: number;
				/** Null when the viewer may not see turfs. */
				turfs: Turf[] | null;
			};
			/** Whether the viewer may remove them. */
			removable: boolean;
		};
		membersHref: string;
		onRemove: () => Promise<void>;
		/** Roles offered for this member; the + button shows when any can be changed. */
		roleChoices?: RoleChoice[];
		onSetRole?: (roleId: string, assigned: boolean) => Promise<void>;
	}

	const { member, membersHref, onRemove, roleChoices = [], onSetRole }: Props = $props();

	let savingRole = $state<string | null>(null);

	async function toggleRole(role: RoleChoice) {
		savingRole = role.id;
		try {
			await onSetRole?.(role.id, !role.assigned);
		} finally {
			savingRole = null;
		}
	}

	const roleItems = $derived(
		roleChoices.map((role) => ({
			label: role.name,
			checked: role.assigned,
			disabled: !role.changeable || savingRole !== null,
			onclick: () => toggleRole(role)
		}))
	);

	const date = (value: Date) =>
		new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

	const verification = $derived(
		member.email_verified ? 'Email Verified' : 'Email Not Yet Verified'
	);

	const columns: DataTableColumn<Turf>[] = [
		{ id: 'code', header: 'Turf', accessorKey: 'code', class: 'font-medium' },
		{ id: 'joined', header: 'Joined', cell: joinedCell, class: 'text-on-surface-subtle' }
	];

	let confirming = $state(false);
	let removing = $state(false);

	async function remove() {
		removing = true;
		try {
			await onRemove();
		} finally {
			removing = false;
			confirming = false;
		}
	}
</script>

{#snippet joinedCell({ row }: { value: unknown; row: Turf })}
	{date(row.joined_at)}
{/snippet}

<PageHeader
	title={member.name}
	breadcrumbs={[{ label: 'Members', href: membersHref }, { label: member.name }]}
/>

<div class="space-y-8">
	<section aria-label="Profile" class="flex flex-wrap items-start gap-4">
		{#if member.image}
			<img
				src={member.image}
				alt=""
				referrerpolicy="no-referrer"
				class="size-20 rounded-full object-cover"
			/>
		{:else}
			<Avatar username={member.name} class="size-20! text-2xl!" />
		{/if}

		<div class="space-y-2 text-sm">
			<div>
				<p class="text-on-surface-subtle">{member.username ?? 'No username'}</p>
				<p class="flex items-center gap-1.5">
					<span class="break-all">{member.email}</span>
					<Tooltip text={verification} triggerClass="flex shrink-0">
						<span role="img" aria-label={verification} class="flex">
							{#if member.email_verified}
								<CheckCircleIcon class="size-4 text-primary" weight="fill" />
							{:else}
								<QuestionIcon class="size-4 text-on-surface-subtle" weight="bold" />
							{/if}
						</span>
					</Tooltip>
				</p>
			</div>

			<Badge>{member.two_factor_enabled ? '2FA enabled' : '2FA not enabled'}</Badge>

			<dl class="flex flex-wrap gap-x-8 gap-y-2">
				<div>
					<dt class="text-on-surface-subtle">Joined organization</dt>
					<dd>{date(member.joined_at)}</dd>
				</div>
				<div>
					<dt class="text-on-surface-subtle">Account created</dt>
					<dd>{date(member.account_created_at)}</dd>
				</div>
			</dl>
		</div>
	</section>

	{#if member.roles}
		<section class="space-y-3">
			<h2 class="text-lg">Assigned roles</h2>
			<div class="flex flex-wrap items-center gap-2">
				{#if member.roles.length}
					<ul class="flex flex-wrap gap-2">
						{#each member.roles as role (role)}
							<li><Badge variant="success" size="sm">{role}</Badge></li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-on-surface-subtle">No assigned roles.</p>
				{/if}
				{#if roleChoices.some((role) => role.changeable)}
					<DropdownMenu items={roleItems} align="start">
						{#snippet trigger(props)}
							<Button {...props} variant="ghost" size="sm" iconOnly aria-label="Assign roles">
								<PlusIcon />
							</Button>
						{/snippet}
					</DropdownMenu>
				{/if}
			</div>
		</section>
	{/if}

	<ActivityCalendar title="Activity in this organization" days={member.activity} />

	<section class="space-y-3">
		<h2 class="text-lg">Canvassing work</h2>
		<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<StatTile label="Door attempts" value={member.canvassing.doorAttempts} />
			<StatTile label="Contacts made" value={member.canvassing.contactsMade} />
			<StatTile label="Locations suggested" value={member.canvassing.locationSuggestions} />
			<StatTile label="Edits suggested" value={member.canvassing.editSuggestions} />
		</div>
		{#if member.canvassing.turfs}
			<div class="rounded-lg border border-outline overflow-hidden">
				<DataTable
					data={member.canvassing.turfs}
					{columns}
					getRowId={(turf) => turf.id}
					label="Turfs joined"
					empty="No turfs joined yet."
					bordered={false}
				/>
			</div>
		{/if}
	</section>

	{#if member.removable}
		<div>
			<Button variant="destructive" onclick={() => (confirming = true)}>Kick Member</Button>
		</div>
	{/if}
</div>

<ConfirmDialog
	open={confirming}
	title="Are you sure?"
	description="{member.name} will lose access to this organization."
	confirmLabel="Kick Member"
	destructive
	loading={removing}
	onConfirm={remove}
	onCancel={() => (confirming = false)}
/>
