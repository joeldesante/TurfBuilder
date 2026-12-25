<script lang="ts">
	import { cn } from '$lib/shared/utils/cn.util';
	import type { SidebarNavEntry } from './types';
	import SidebarSection from './SidebarSection.svelte';
	import SidebarItem from './SidebarItem.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import Avatar from '$components/data-display/avatar/Avatar.svelte';
	import AppDropdownMenu from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import type { DropdownMenuEntry } from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import BuildingsIcon from 'phosphor-svelte/lib/BuildingsIcon';
	import SignOutIcon from 'phosphor-svelte/lib/SignOutIcon';
	import SunIcon from 'phosphor-svelte/lib/SunIcon';
	import MoonIcon from 'phosphor-svelte/lib/MoonIcon';
	import DesktopIcon from 'phosphor-svelte/lib/DesktopIcon';
	import SidebarSimpleIcon from 'phosphor-svelte/lib/SidebarSimpleIcon';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
	import { untrack } from 'svelte';
	type Theme = 'light' | 'dark' | 'system';

	interface Props {
		nav: SidebarNavEntry[];
		currentPath?: string;
		collapsed?: boolean;
		mobileOpen?: boolean;
		username?: string;
		applicationName?: string;
		theme?: Theme;
		panelTitle?: string;
		onpanelback?: () => void;
		/** Where "Organizations" leads; omit to hide the link. */
		orgsHref?: string;
		onsignout?: () => void;
		onthemechange?: (theme: Theme) => void;
		class?: string;
		[key: string]: unknown;
	}

	let {
		nav,
		currentPath = '',
		collapsed = $bindable(false),
		mobileOpen = $bindable(false),
		username = 'User',
		applicationName = 'TurfBuilder',
		theme = 'system',
		panelTitle,
		onpanelback,
		orgsHref,
		onsignout,
		onthemechange,
		class: className = '',
		...restProps
	}: Props = $props();

	const allNavHrefs = $derived(
		nav.flatMap((entry) => {
			if (entry.kind === 'item') return [entry.item.href];
			if (entry.kind === 'section')
				return entry.section.items.flatMap((i) =>
					'href' in i ? [i.href] : i.items.map((sub) => sub.href)
				);
			return [];
		})
	);

	function isActive(href: string): boolean {
		const normHref = href.endsWith('/') ? href : href + '/';
		const normPath = currentPath.endsWith('/') ? currentPath : currentPath + '/';

		// Use exact match if this href is a prefix of any sibling nav href,
		// so a root item (e.g. /o/foo/s/) isn't permanently active on sub-pages.
		const isPrefixOfSibling = allNavHrefs.some((other) => {
			const normOther = other.endsWith('/') ? other : other + '/';
			return normOther !== normHref && normOther.startsWith(normHref);
		});

		if (isPrefixOfSibling) {
			return normPath === normHref;
		}
		return normPath.startsWith(normHref);
	}

	// Close mobile sidebar on navigation
	let prevPath = $state(untrack(() => currentPath));
	$effect(() => {
		if (currentPath !== prevPath) {
			mobileOpen = false;
			prevPath = currentPath;
		}
	});

	let sidebarClass = $derived(
		cn(
			'relative flex flex-col bg-surface-container-lowest h-dvh border-r border-outline-subtle overflow-hidden',
			// Mobile: fixed overlay, slide in/out
			'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50',
			mobileOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
			'max-md:transition-transform max-md:duration-200 max-md:ease-in-out',
			// Width
			collapsed ? 'md:w-16' : 'md:w-[250px]',
			'max-md:w-[280px]',
			'md:transition-[width] md:duration-200',
			className
		)
	);

	const themeIcons: Record<Theme, typeof SunIcon> = {
		light: SunIcon,
		dark: MoonIcon,
		system: DesktopIcon
	};

	let userTriggerClass = $derived(
		[
			'flex items-center gap-3 w-full px-3 h-10 md:h-9 rounded-lg',
			'text-on-surface hover:bg-surface-container',
			'transition-colors duration-150 cursor-pointer',
			collapsed ? 'justify-center px-0' : ''
		]
			.filter(Boolean)
			.join(' ')
	);

	let userMenuItems = $derived<DropdownMenuEntry[]>([
		...(['light', 'dark', 'system'] as Theme[]).map((t) => ({
			label: t.charAt(0).toUpperCase() + t.slice(1),
			icon: themeIcons[t],
			onclick: () => onthemechange?.(t),
			active: theme === t
		})),
		{ separator: true as const },
		{ label: 'Sign Out', icon: SignOutIcon, onclick: onsignout }
	]);
</script>

<!-- Mobile backdrop -->
{#if mobileOpen}
	<div
		class="fixed inset-0 z-40 bg-scrim md:hidden"
		aria-hidden="true"
		onclick={() => (mobileOpen = false)}
	></div>
{/if}

<!-- Sidebar -->
<nav
	aria-label="System navigation"
	class={sidebarClass}
	onkeydown={(e) => e.key === 'Escape' && (mobileOpen = false)}
	{...restProps}
>
	<!-- Top bar: collapse toggle (desktop) / close button (mobile) -->
	{#if panelTitle}
		<div class="flex {collapsed ? 'flex-col' : 'flex-row items-center'} shrink-0 px-2 pt-3 pb-1">
			<Button
				variant="ghost"
				iconOnly
				aria-label="Back to main navigation"
				onclick={onpanelback}
				class="text-on-surface-subtle hover:text-on-surface shrink-0"
			>
				<ArrowLeftIcon />
			</Button>
			{#if !collapsed}
				<span class="pl-2 text-sm font-semibold text-on-surface truncate flex-1">{panelTitle}</span>
			{/if}
			<div class="hidden md:flex {collapsed ? 'justify-center' : ''}">
				<Button
					variant="ghost"
					iconOnly
					aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					onclick={() => (collapsed = !collapsed)}
					class="text-on-surface-subtle hover:text-on-surface"
				>
					<SidebarSimpleIcon />
				</Button>
			</div>
			<div class="flex md:hidden {collapsed ? '' : 'ml-auto'}">
				<Button
					variant="ghost"
					iconOnly
					aria-label="Close menu"
					onclick={() => (mobileOpen = false)}
				>
					<XIcon />
				</Button>
			</div>
		</div>
	{:else}
		<div class="flex items-center shrink-0 px-2 pt-3 pb-1">
			{#if !collapsed}
				<span class="pl-4 text-sm font-semibold text-on-surface truncate">{applicationName}</span>
			{/if}
			<div class="hidden md:block {collapsed ? 'mx-auto' : 'ml-auto'}">
				<Button
					variant="ghost"
					iconOnly
					aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					onclick={() => (collapsed = !collapsed)}
					class="text-on-surface-subtle hover:text-on-surface"
				>
					<SidebarSimpleIcon />
				</Button>
			</div>
			<div class="flex md:hidden ml-auto">
				<Button
					variant="ghost"
					iconOnly
					aria-label="Close menu"
					onclick={() => (mobileOpen = false)}
				>
					<XIcon />
				</Button>
			</div>
		</div>
	{/if}

	<!-- Navigation items -->
	<div class="relative flex-1 overflow-y-auto overflow-x-hidden px-2 py-1">
		<div class="flex flex-col gap-1">
			{#each nav as entry}
				{#if entry.kind === 'item'}
					<SidebarItem item={entry.item} active={isActive(entry.item.href)} {collapsed} />
				{:else}
					<SidebarSection section={entry.section} {currentPath} {collapsed} />
				{/if}
			{/each}
		</div>
	</div>

	<!-- User menu -->
	<div class="shrink-0 border-t border-outline-subtle px-2 py-3 flex flex-col gap-1">
		{#if orgsHref}
			<SidebarItem
				item={{ label: 'Organizations', href: orgsHref, icon: BuildingsIcon }}
				active={false}
				{collapsed}
			/>
		{/if}
		<AppDropdownMenu items={userMenuItems} side="top" align="start" sideOffset={8}>
			{#snippet children()}
				<div class={userTriggerClass} title={collapsed ? username : undefined}>
					<Avatar {username} size="sm" />
					{#if !collapsed}
						<span class="truncate text-sm font-medium">{username}</span>
					{/if}
				</div>
			{/snippet}
		</AppDropdownMenu>
	</div>
</nav>
