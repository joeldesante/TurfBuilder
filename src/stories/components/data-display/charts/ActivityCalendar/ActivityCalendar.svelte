<script lang="ts">
	import ChartFrame from '../ChartFrame/ChartFrame.svelte';
	import ChartTooltip from '../ChartTooltip/ChartTooltip.svelte';

	interface Props {
		title: string;
		/** Days with activity, as `YYYY-MM-DD`. Days left out had none. */
		days: { day: string; count: number }[];
		/** The last day shown, `YYYY-MM-DD`; today (UTC) by default. */
		end?: string;
	}

	const { title, days, end = new Date().toISOString().slice(0, 10) }: Props = $props();

	const WEEKS = 53;
	const DAY_MS = 86_400_000;
	const LEFT = 28;
	const TOP = 16;

	const counts = $derived(new Map(days.map((d) => [d.day, d.count])));
	const top = $derived(Math.max(1, ...days.map((d) => d.count)));

	/** Every day from the Sunday 52 weeks back up to `end`, a column per week. */
	const cells = $derived.by(() => {
		const last = Date.parse(`${end}T00:00:00Z`);
		const first = last - (new Date(last).getUTCDay() + (WEEKS - 1) * 7) * DAY_MS;
		return Array.from({ length: (last - first) / DAY_MS + 1 }, (_, i) => {
			const date = new Date(first + i * DAY_MS);
			const day = date.toISOString().slice(0, 10);
			return { day, date, week: Math.floor(i / 7), weekday: i % 7, count: counts.get(day) ?? 0 };
		});
	});

	const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
		date.toLocaleDateString('en-US', { timeZone: 'UTC', ...options });

	/** A label over the first week of each month. */
	const months = $derived(
		cells.filter((c) => c.weekday === 0 && c.date.getUTCDate() <= 7)
	);

	/** Four strengths of the theme's green, as GitHub does; the empty color for none. */
	const fill = (count: number) =>
		count === 0
			? 'var(--chart-seq-empty)'
			: `color-mix(in oklab, var(--primary) ${Math.ceil((count / top) * 4) * 25}%, var(--chart-seq-empty))`;

	const describe = (count: number) =>
		count === 0 ? 'No activity' : `${count} ${count === 1 ? 'action' : 'actions'}`;

	let active = $state<{ day: string; date: Date; count: number; x: number; y: number } | null>(null);
</script>

<ChartFrame {title} height={TOP + 7 * 14} class="border-0 p-0!">
	{#snippet children(width: number)}
		{@const step = Math.max(11, Math.min(16, Math.floor((width - LEFT) / WEEKS)))}
		<div class="overflow-x-auto">
			<svg
				width={LEFT + WEEKS * step}
				height={TOP + 7 * step}
				role="img"
				aria-label="{title}. {days.length} active days in the last year; the table lists them."
			>
				{#each months as month (month.day)}
					<text x={LEFT + month.week * step} y="11" font-size="11" fill="var(--chart-ink-muted)">
						{format(month.date, { month: 'short' })}
					</text>
				{/each}
				{#each [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']] as const as [row, label] (label)}
					<text x="0" y={TOP + row * step + step / 2} dy="0.32em" font-size="11" fill="var(--chart-ink-muted)">
						{label}
					</text>
				{/each}
				{#each cells as cell (cell.day)}
					<rect
						data-day={cell.day}
						x={LEFT + cell.week * step}
						y={TOP + cell.weekday * step}
						width={step - 2}
						height={step - 2}
						rx="2"
						fill={fill(cell.count)}
						role="presentation"
						onpointerenter={() =>
							(active = { ...cell, x: LEFT + cell.week * step, y: TOP + cell.weekday * step })}
						onpointerleave={() => (active = null)}
					/>
				{/each}
			</svg>
		</div>
		{#if active}
			<ChartTooltip
				heading={format(active.date, { month: 'short', day: 'numeric', year: 'numeric' })}
				x={active.x}
				y={active.y + step}
				containerWidth={width}
				rows={[{ color: fill(active.count), label: 'Activity', value: describe(active.count) }]}
			/>
		{/if}
	{/snippet}

	{#snippet table()}
		<table>
			<caption>{title}</caption>
			<thead><tr><th scope="col">Day</th><th scope="col">Actions</th></tr></thead>
			<tbody>
				{#each days as day (day.day)}
					<tr><th scope="row">{day.day}</th><td>{day.count}</td></tr>
				{/each}
			</tbody>
		</table>
	{/snippet}
</ChartFrame>
