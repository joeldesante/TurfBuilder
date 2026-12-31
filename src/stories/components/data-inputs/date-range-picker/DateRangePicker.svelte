<script lang="ts">
	import { Popover, RangeCalendar } from 'bits-ui';
	import { parseDate, type DateValue } from '@internationalized/date';
	import CalendarBlankIcon from 'phosphor-svelte/lib/CalendarBlankIcon';
	import CaretLeftIcon from 'phosphor-svelte/lib/CaretLeftIcon';
	import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';
	import Button from '$components/actions/button/Button.svelte';

	interface Props {
		/** The first day, as YYYY-MM-DD. Empty with `to` means all time. */
		from?: string;
		/** The last day, as YYYY-MM-DD. */
		to?: string;
		'aria-label'?: string;
	}

	let { from = $bindable(''), to = $bindable(''), 'aria-label': ariaLabel }: Props = $props();

	type Range = { start: DateValue | undefined; end: DateValue | undefined };

	const asRange = (): Range => ({
		start: from ? parseDate(from) : undefined,
		end: to ? parseDate(to) : undefined
	});

	// What is picked in the calendar; it applies once both ends are chosen.
	let picked = $state<Range>(asRange());
	let open = $state(false);

	const format = new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		timeZone: 'UTC'
	});
	const label = $derived(
		from && to ? format.formatRange(new Date(from), new Date(to)) : 'All time'
	);

	function choose(range: Range) {
		if (!range.start || !range.end) return;
		from = range.start.toString();
		to = range.end.toString();
		open = false;
	}

	function clear() {
		from = to = '';
		picked = asRange();
		open = false;
	}

	const navClass =
		'inline-flex size-8 items-center justify-center rounded-sm text-on-surface hover:bg-surface-container-high';
</script>

<Popover.Root bind:open onOpenChange={(next) => next && (picked = asRange())}>
	<Popover.Trigger
		aria-label={ariaLabel}
		class="inline-flex h-12 cursor-pointer items-center gap-2 rounded-sm border border-outline bg-surface px-3 text-base text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:h-10"
	>
		{label}
		<CalendarBlankIcon size={16} class="shrink-0 text-on-surface-subtle" />
	</Popover.Trigger>
	<Popover.Portal>
		<Popover.Content
			sideOffset={6}
			collisionPadding={8}
			class="z-50 rounded-xl border border-outline bg-surface-container p-4 shadow-lg"
		>
			<RangeCalendar.Root
				bind:value={picked}
				onValueChange={choose}
				weekdayFormat="short"
				locale="en"
			>
				{#snippet children({ months, weekdays })}
					<RangeCalendar.Header class="mb-3 flex items-center justify-between">
						<RangeCalendar.PrevButton class={navClass}>
							<CaretLeftIcon size={16} />
						</RangeCalendar.PrevButton>
						<RangeCalendar.Heading class="text-sm font-semibold text-on-surface" />
						<RangeCalendar.NextButton class={navClass}>
							<CaretRightIcon size={16} />
						</RangeCalendar.NextButton>
					</RangeCalendar.Header>
					{#each months as month (month.value)}
						<RangeCalendar.Grid class="border-collapse">
							<RangeCalendar.GridHead>
								<RangeCalendar.GridRow class="flex">
									{#each weekdays as day (day)}
										<RangeCalendar.HeadCell
											class="w-9 pb-1 text-center text-xs font-normal text-on-surface-subtle"
										>
											{day}
										</RangeCalendar.HeadCell>
									{/each}
								</RangeCalendar.GridRow>
							</RangeCalendar.GridHead>
							<RangeCalendar.GridBody>
								{#each month.weeks as week (week)}
									<RangeCalendar.GridRow class="flex">
										{#each week as date (date)}
											<RangeCalendar.Cell {date} month={month.value} class="size-9 p-0">
												<RangeCalendar.Day
													class="inline-flex size-9 cursor-pointer items-center justify-center rounded-sm text-sm text-on-surface hover:bg-surface-container-high data-[outside-month]:pointer-events-none data-[outside-month]:opacity-30 data-[selected]:bg-primary-container data-[selected]:text-on-primary-container data-[selection-end]:bg-primary data-[selection-end]:text-on-primary data-[selection-start]:bg-primary data-[selection-start]:text-on-primary"
												/>
											</RangeCalendar.Cell>
										{/each}
									</RangeCalendar.GridRow>
								{/each}
							</RangeCalendar.GridBody>
						</RangeCalendar.Grid>
					{/each}
				{/snippet}
			</RangeCalendar.Root>
			<div class="mt-3 flex justify-end">
				<Button variant="ghost" size="sm" onclick={clear}>All time</Button>
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
