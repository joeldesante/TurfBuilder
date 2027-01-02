<script lang="ts">
	import { cn } from '$lib/shared/utils/cn.util';
	import type { Snippet } from 'svelte';

	interface BreadcrumbItem {
		label: string;
		href?: string;
	}

	interface Props {
		title: string;
		subheading?: string;
		breadcrumbs?: BreadcrumbItem[];
		actions?: Snippet;
		class?: string;
		[key: string]: unknown;
	}

	let {
		title,
		subheading,
		breadcrumbs,
		actions,
		class: className = '',
		...restProps
	}: Props = $props();

	let containerClass = $derived(cn('pt-2 lg:pt-4 pb-2 lg:pb-6 select-none', className));
</script>

<div class={containerClass} {...restProps}>
	{#if breadcrumbs && breadcrumbs.length > 0}
		<nav aria-label="Breadcrumb" class="mb-6">
			<ol class="flex items-center gap-1 text-sm text-on-surface-subtle">
				{#each breadcrumbs as crumb, i}
					{#if i > 0}
						<li aria-hidden="true" class="select-none">/</li>
					{/if}
					<li>
						{#if crumb.href}
							<a
								href={crumb.href}
								class="text-on-surface-subtle hover:text-on-surface no-underline transition-colors duration-150"
							>
								{crumb.label}
							</a>
						{:else}
							<span class="text-on-surface">{crumb.label}</span>
						{/if}
					</li>
				{/each}
			</ol>
		</nav>
	{/if}

	<div class="flex items-center justify-between gap-4 min-h-10">
		<div class="space-y-2 flex-1">
			<h1 class="text-xl lg:text-2xl text-on-surface">{title}</h1>
			{#if subheading}
				<p class="mt-1 text-sm text-on-surface-subtle">{subheading}</p>
			{/if}
		</div>
		{#if actions}
			<div class="flex items-center gap-3 shrink-0">
				{@render actions()}
			</div>
		{/if}
	</div>
</div>
