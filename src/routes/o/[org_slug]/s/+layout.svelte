<script lang="ts">
	import type { AppSettings } from '$lib/server/settings';
	import type { User } from 'better-auth';
	import { page } from '$app/stores';
	import { authClient } from '$lib/client';
	import { goto } from '$app/navigation';
	import { themeStore } from '$lib/theme.svelte';
	import Sidebar from '$components/layout/fragments/sidebar/Sidebar.svelte';
	import { buildStaffNav, buildBucketNav } from './sidebar-nav';
	import Button from '$components/actions/button/Button.svelte';
	import ListIcon from 'phosphor-svelte/lib/ListIcon';
	import BetaBanner from '$components/feedback/beta-banner/BetaBanner.svelte';
	import SearchBox from '$components/data-inputs/searchbox/SearchBox.svelte';

	const { children, data } = $props<{
		children: () => any;
		data: {
			config: AppSettings;
			user: User;
			organization: { id: string; name: string; slug: string };
			buckets: { id: string; name: string; slug: string }[];
			betaBannerDismissed: boolean;
		};
	}>();

	let mobileOpen = $state(false);
	let isSearchOpen = $state(false);
	let searchDialog: HTMLDialogElement;
	let searchContent: HTMLDivElement;
	let cancelClose: (() => void) | null = null;

	function closeSearch() {
		isSearchOpen = false;
		searchDialog.classList.add('closing');
		const onEnd = () => {
			searchDialog.classList.remove('closing');
			searchDialog.close();
			cancelClose = null;
		};
		searchDialog.addEventListener('animationend', onEnd, { once: true });
		cancelClose = () => {
			searchDialog.removeEventListener('animationend', onEnd);
			searchDialog.classList.remove('closing');
			cancelClose = null;
		};
	}

	function handleKeydown(e: KeyboardEvent) {
		if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
			e.preventDefault();
			if (!isSearchOpen) {
				cancelClose?.();
				isSearchOpen = true;
				searchDialog.showModal();
			} else {
				closeSearch();
			}
		}
	}

	function handleDialogClick(e: MouseEvent) {
		if (!searchContent.contains(e.target as Node)) closeSearch();
	}

	async function logout() {
		await authClient.signOut();
		location.href = '/auth/signin/';
	}

	const bucketRouteMatch = $derived(
		$page.url.pathname.match(/\/o\/[^/]+\/s\/universe\/buckets\/([^/]+)(?:\/|$)/)
	);
	const activeBucketSlug = $derived(
		bucketRouteMatch && bucketRouteMatch[1] !== 'new' ? bucketRouteMatch[1] : null
	);
	const activeBucket = $derived(
		activeBucketSlug ? data.buckets.find((b: { id: string; name: string; slug: string }) => b.slug === activeBucketSlug) ?? null : null
	);

	// The bucket layout streams its location count, so the sidebar badge fills in once it arrives
	// instead of holding up the page.
	let locationCount = $state<number | null>(null);
	let countSource: unknown = undefined;
	$effect(() => {
		const pending = $page.data.locationCount as Promise<number | null> | number | null | undefined;
		// Moving between a bucket's pages keeps the same count; only a new one clears the badge.
		if (pending === countSource) return;
		countSource = pending;
		locationCount = null;
		// Only the latest count may land: a slow one for a bucket already left is dropped.
		Promise.resolve(pending ?? null).then((count) => {
			if (countSource === pending) locationCount = count;
		});
	});

	const nav = $derived(
		activeBucket
			? buildBucketNav(
					data.organization.slug,
					activeBucket.slug,
					activeBucket.filter,
					locationCount
				)
			: buildStaffNav(data.organization.slug, data.activePlugins, data.organization, data.buckets)
	);
	const panelTitle = $derived(activeBucket ? activeBucket.name : undefined);

	function handlePanelBack() {
		goto(`/o/${data.organization.slug}/s`);
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<dialog
	bind:this={searchDialog}
	class="w-screen h-screen max-w-none max-h-none bg-scrim p-0 border-0 [animation:dialog-fade-in_75ms_ease] [&.closing]:[animation:dialog-fade-out_75ms_ease]"
	onclick={handleDialogClick}
	oncancel={(e) => { e.preventDefault(); closeSearch(); }}
>
	<div class="w-full h-full flex justify-center items-start pt-[20%]">
		<div bind:this={searchContent} class="w-3/4">
			<SearchBox close={closeSearch} {nav} open={isSearchOpen} />
		</div>
	</div>
</dialog>

<svelte:head>
	<title>Dashboard | {data.config?.application_name ?? 'TurfBuilder'}</title>
</svelte:head>

<div class="flex h-dvh">
	<Sidebar
		nav={nav}
		currentPath={$page.url.pathname}
		username={data.user.name}
		applicationName={data.config?.application_name ?? 'TurfBuilder'}
		theme={themeStore.theme}
		onthemechange={themeStore.setTheme}
		panelTitle={panelTitle}
		onpanelback={activeBucket ? handlePanelBack : undefined}
		bind:mobileOpen
		orgsHref="/orgs"
		onsignout={logout}
	/>

	<main class="relative flex-1 flex flex-col bg-surface overflow-hidden">
		<BetaBanner dismissed={data.betaBannerDismissed} />
		<div class="md:hidden flex items-center px-4 pt-3 pb-1">
			<Button variant="ghost" iconOnly aria-label="Open menu" onclick={() => (mobileOpen = true)}>
				<ListIcon />
			</Button>
		</div>
		<!-- Positioned, so absolute descendants (sr-only text, tooltips) are clipped and
		     scrolled here. Unpositioned, Firefox sizes the document by them, and the page
		     scrolls on past the shell. -->
		<div class="relative flex-1 overflow-y-auto px-5 pb-5">
			{@render children()}
		</div>
	</main>
</div>
