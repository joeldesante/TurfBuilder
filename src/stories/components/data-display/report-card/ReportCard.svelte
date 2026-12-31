<script lang="ts">
	import Button from '$components/actions/button/Button.svelte';
	import DropdownMenu from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import BarChart from '$components/data-display/charts/BarChart/BarChart.svelte';
	import ChartFrame from '$components/data-display/charts/ChartFrame/ChartFrame.svelte';
	import LineChart from '$components/data-display/charts/LineChart/LineChart.svelte';
	import { seriesColor } from '$components/data-display/charts/chart-utils';
	import DataTable from '$components/data-display/data-table/DataTable.svelte';
	import StatTile from '$components/data-display/stat-tile/StatTile.svelte';
	import DateRangePicker from '$components/data-inputs/date-range-picker/DateRangePicker.svelte';
	import Dropdown from '$components/data-inputs/dropdown/Dropdown.svelte';
	import ToggleGroup from '$components/data-inputs/toggle-group/ToggleGroup.svelte';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import { ApiError } from '$lib/client/api';
	import { apiReportSource, type ReportSource } from '$lib/client/report-source';
	import type { Granularity } from '$lib/shared/types/charts.types';
	import type { ChoiceReport, Report, ReportMetric } from '$lib/shared/types/reports.types';

	interface Props {
		/** The buckets the user can view. */
		buckets: { id: string; name: string }[];
		/** Where the choices and data come from; replaced in stories and tests. */
		source?: ReportSource;
		/** Shows a remove button that calls this. */
		onRemove?: () => void;
	}

	const { buckets, source = apiReportSource, onRemove }: Props = $props();

	/** Offered beside the surveys: numbers about the canvassing itself. */
	const ACTIVITY = 'activity';
	const metrics: { value: ReportMetric; label: string }[] = [
		{ value: 'doors', label: 'Doors knocked' },
		{ value: 'contacts', label: 'Contacts made' },
		{ value: 'contact-rate', label: 'Contact rate' },
		{ value: 'coverage', label: 'Coverage' }
	];
	const questionTypes: Record<string, string> = {
		radio: 'Choose one',
		check: 'Multiple select',
		text: 'Text response'
	};
	const filterKinds = ['List', 'Turf', 'Canvasser'] as const;
	type FilterKind = (typeof filterKinds)[number];
	const views = [
		{ value: 'totals', label: 'Totals' },
		{ value: 'time', label: 'Over time' }
	];
	const intervals = [
		{ value: 'day', label: 'Day' },
		{ value: 'week', label: 'Week' },
		{ value: 'month', label: 'Month' }
	];
	const responseColumns = [
		{ id: 'response', header: 'Response' },
		{ id: 'canvasser', header: 'Canvasser', nowrap: true },
		{ id: 'date', header: 'Date', nowrap: true }
	];

	let bucketId = $state('');
	let sourceId = $state('');
	let itemId = $state('');
	let from = $state('');
	let to = $state('');
	let view = $state('totals');
	let interval = $state<Granularity>('day');
	let filters = $state<FilterKind[]>([]);
	let listId = $state('');
	let turfId = $state('');
	let canvasserId = $state('');

	let surveys = $state<{ id: string; name: string }[]>([]);
	let questions = $state<{ id: string; question_text: string; question_type: string }[]>([]);
	let lists = $state<{ id: string; name: string }[]>([]);
	let turfs = $state<{ id: string; code: string }[]>([]);
	let canvassers = $state<{ id: string; name: string }[]>([]);
	let report = $state<Report | null>(null);
	let problem = $state('');

	const isActivity = $derived(sourceId === ACTIVITY);
	const question = $derived(
		isActivity ? undefined : questions.find((entry) => entry.id === itemId)
	);
	const metric = $derived(isActivity ? metrics.find((entry) => entry.value === itemId) : undefined);
	const title = $derived(question?.question_text ?? metric?.label ?? '');
	const subtitle = $derived(
		isActivity
			? 'Canvassing activity'
			: `${surveys.find((survey) => survey.id === sourceId)?.name} survey`
	);

	/**
	 * Loads something whenever what `load` reads changes. An answer that arrives
	 * after a newer request has been made is dropped.
	 */
	function follow<T>(
		load: () => Promise<T> | null,
		use: (value: T) => void,
		fail: (e: unknown) => void
	) {
		$effect(() => {
			let current = true;
			load()?.then(
				(value) => current && use(value),
				(e) => current && fail(e)
			);
			return () => {
				current = false;
			};
		});
	}

	// Someone who may not see surveys or lists is offered none.
	follow(
		() => (bucketId ? source.surveys(bucketId) : null),
		(value) => (surveys = value),
		() => (surveys = [])
	);
	follow(
		() => (bucketId ? source.lists(bucketId) : null),
		(value) => (lists = value),
		() => (lists = [])
	);
	follow(
		() => (sourceId && !isActivity ? source.questions(sourceId) : null),
		(value) => (questions = value),
		() => (questions = [])
	);
	follow(
		() => (listId ? source.turfs(listId) : null),
		(value) => (turfs = value),
		() => (turfs = [])
	);
	follow(
		() => {
			const subject = metric ? { metric: metric.value } : question && { questionId: question.id };
			if (!bucketId || !subject) return null;
			problem = '';
			return source.report(bucketId, {
				subject,
				from: from || null,
				to: to || null,
				interval,
				listId: listId || null,
				turfId: turfId || null,
				canvasserId: canvasserId || null
			});
		},
		(value) => {
			report = value.report;
			canvassers = value.canvassers;
		},
		(e) => {
			report = null;
			problem = e instanceof ApiError ? e.message : 'The report could not be loaded.';
		}
	);

	function clearReport() {
		report = null;
		problem = '';
	}

	function chooseBucket() {
		sourceId = itemId = listId = turfId = canvasserId = '';
		filters = [];
		surveys = [];
		lists = [];
		canvassers = [];
		clearReport();
	}

	function chooseSource() {
		itemId = '';
		questions = [];
		clearReport();
	}

	function removeFilter(kind: FilterKind) {
		// A turf belongs to a list, so it goes when the list does.
		const gone = kind === 'List' ? ['List', 'Turf'] : [kind];
		filters = filters.filter((filter) => !gone.includes(filter));
		if (gone.includes('List')) listId = '';
		if (gone.includes('Turf')) turfId = '';
		if (gone.includes('Canvasser')) canvasserId = '';
	}

	const percent = (share: number) => `${Math.round(share * 100)}%`;
	const share = (count: number, of: number) => (of ? count / of : 0);

	/** Each answer's share of those who answered, in the same colors in every chart. */
	function parts(data: ChoiceReport) {
		return data.answers.map((label, i) => ({
			label,
			count: data.counts[i],
			share: share(data.counts[i], data.respondents),
			color: seriesColor(i)
		}));
	}

	/** One series per answer: its share of each period's respondents. */
	function shares(data: ChoiceReport) {
		return data.answers.map((answer, i) => ({
			key: answer,
			label: answer,
			points: data.periods.map((period) => ({
				date: period.date,
				value: share(period.counts[i], period.respondents)
			}))
		}));
	}
</script>

<section class="flex flex-col gap-4 rounded-lg border border-outline-subtle p-4">
	<div class="flex flex-wrap items-center gap-2 text-lg">
		<span>From</span>
		<Dropdown
			aria-label="Bucket"
			bind:value={bucketId}
			onValueChange={chooseBucket}
			items={buckets.map((bucket) => ({ value: bucket.id, label: bucket.name }))}
			placeholder="a bucket"
		/>
		<Dropdown
			aria-label="Source"
			bind:value={sourceId}
			onValueChange={chooseSource}
			items={[
				{ value: ACTIVITY, label: 'Canvassing activity', group: 'Canvassing' },
				...surveys.map((survey) => ({ value: survey.id, label: survey.name, group: 'Surveys' }))
			]}
			disabled={!bucketId}
			placeholder="a source"
		/>
		<span>show</span>
		<Dropdown
			aria-label="Question"
			bind:value={itemId}
			onValueChange={clearReport}
			items={isActivity
				? metrics
				: questions.map((entry) => ({
						value: entry.id,
						label: entry.question_text,
						description: questionTypes[entry.question_type]
					}))}
			disabled={!sourceId}
			placeholder={isActivity ? 'a number' : 'a question'}
		/>
		<span>during</span>
		<DateRangePicker aria-label="Date range" bind:from bind:to />

		{#if onRemove}
			<Button variant="ghost" iconOnly class="ml-auto" aria-label="Remove" onclick={onRemove}>
				<XIcon size={16} />
			</Button>
		{/if}
	</div>

	<div class="flex flex-wrap items-center gap-2">
		{#each filters as filter (filter)}
			<div class="flex items-center gap-1 text-sm">
				<span>{filter}</span>
				{#if filter === 'List'}
					<Dropdown
						size="sm"
						aria-label="List"
						bind:value={listId}
						onValueChange={() => (turfId = '')}
						items={lists.map((list) => ({ value: list.id, label: list.name }))}
						placeholder="any"
					/>
				{:else if filter === 'Turf'}
					<Dropdown
						size="sm"
						aria-label="Turf"
						bind:value={turfId}
						items={turfs.map((turf) => ({ value: turf.id, label: turf.code }))}
						disabled={!listId}
						placeholder={listId ? 'any' : 'pick a list first'}
					/>
				{:else}
					<Dropdown
						size="sm"
						aria-label="Canvasser"
						bind:value={canvasserId}
						items={canvassers.map((person) => ({ value: person.id, label: person.name }))}
						placeholder="anyone"
					/>
				{/if}
				<Button
					variant="ghost"
					size="sm"
					iconOnly
					aria-label={`Remove ${filter} filter`}
					onclick={() => removeFilter(filter)}
				>
					<XIcon size={12} />
				</Button>
			</div>
		{/each}
		<DropdownMenu
			align="start"
			items={filterKinds.map((kind) => ({
				label: kind,
				disabled: filters.includes(kind) || (kind === 'Turf' && !filters.includes('List')),
				onclick: () => filters.push(kind)
			}))}
		>
			+ Add filter
		</DropdownMenu>
	</div>

	{#if problem}
		<p class="py-10 text-center text-sm text-error" role="alert">{problem}</p>
	{:else if !title}
		<p class="py-10 text-center text-sm text-on-surface-subtle">
			Pick a bucket, then what to show, to see the chart.
		</p>
	{:else if !report}
		<p class="py-10 text-center text-sm text-on-surface-subtle" role="status">Loading...</p>
	{:else if report.kind === 'activity'}
		{@const rate = itemId === 'contact-rate' || itemId === 'coverage'}
		{#if view === 'time'}
			<BarChart
				{title}
				{subtitle}
				series={[{ key: itemId, label: title, points: report.periods }]}
				granularity={interval}
				format={rate ? 'percent' : 'number'}
			/>
		{:else}
			<StatTile label={title} value={report.total} format={rate ? 'percent' : 'number'} />
		{/if}
	{:else if report.kind === 'text'}
		<div class="flex flex-col gap-3">
			<div>
				<h3 class="text-sm font-medium">{title}</h3>
				<p class="text-xs text-on-surface-subtle">
					{subtitle}. {report.total}
					{report.total === 1 ? 'response' : 'responses'}
					{#if report.total > report.responses.length}
						, showing the newest {report.responses.length}
					{/if}
				</p>
			</div>
			{#if report.total === 0}
				<p class="py-6 text-center text-sm text-on-surface-subtle">No responses yet.</p>
			{:else}
				<DataTable
					label={title}
					data={report.responses}
					columns={responseColumns}
					sorting
					pagination
				/>
			{/if}
		</div>
	{:else if report.respondents === 0}
		<p class="py-10 text-center text-sm text-on-surface-subtle">No responses yet.</p>
	{:else if view === 'time' && report.multiple}
		<LineChart
			{title}
			subtitle={`${subtitle}. Share of people who picked each, so they can pass 100%.`}
			series={shares(report)}
			granularity={interval}
			format="percent"
		/>
	{:else if view === 'time'}
		<BarChart {title} {subtitle} series={shares(report)} granularity={interval} format="percent" />
	{:else if report.multiple}
		{@const options = parts(report).sort((a, b) => b.count - a.count)}
		<ChartFrame {title} {subtitle} height={options.length * 36 + 24}>
			<ul class="flex flex-col gap-2 text-sm">
				{#each options as option (option.label)}
					<li class="grid grid-cols-[6rem_minmax(0,1fr)_3rem] items-center gap-3">
						<span class="truncate" title={option.label}>{option.label}</span>
						<div class="h-7 rounded-md bg-surface-container">
							<div
								class="h-full rounded-md"
								style:width={percent(option.share)}
								style:background={option.color}
							></div>
						</div>
						<span class="text-right text-on-surface-subtle">{percent(option.share)}</span>
					</li>
				{/each}
			</ul>
			<p class="mt-2 text-xs text-on-surface-subtle">
				{report.respondents} people, could pick several
			</p>
		</ChartFrame>
	{:else}
		{@const segments = parts(report)}
		<ChartFrame {title} {subtitle} height={40}>
			{#snippet legend()}
				<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
					{#each segments as part (part.label)}
						<li class="flex items-center gap-1.5">
							<span class="size-3 rounded-sm" style:background={part.color}></span>
							{part.label}
							<span class="text-on-surface-subtle">{percent(part.share)} ({part.count})</span>
						</li>
					{/each}
				</ul>
			{/snippet}

			<!-- The legend above gives the same numbers as text. -->
			<div class="flex h-full gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
				{#each segments as part (part.label)}
					<div
						style:flex-grow={part.share}
						style:background={part.color}
						title={`${part.label}: ${percent(part.share)}`}
					></div>
				{/each}
			</div>
		</ChartFrame>
	{/if}

	{#if report && report.kind !== 'text'}
		<div class="flex flex-wrap items-center justify-between gap-2">
			<!-- Pressing the chosen item again would clear it, so an empty value is ignored. -->
			<ToggleGroup
				label="Chart type"
				hideLabel
				items={views}
				bind:value={() => view, (next) => next && (view = next)}
			/>
			{#if view === 'time'}
				<ToggleGroup
					label="Period"
					hideLabel
					items={intervals}
					bind:value={() => interval, (next) => next && (interval = next as Granularity)}
				/>
			{/if}
		</div>
	{/if}
</section>
