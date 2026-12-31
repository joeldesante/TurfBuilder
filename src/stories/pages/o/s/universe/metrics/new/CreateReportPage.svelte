<script lang="ts">
	import PageHeader from '$components/layout/fragments/page-header/PageHeader.svelte';
	import Button from '$components/actions/button/Button.svelte';
	import DropdownMenu from '$components/actions/dropdown-menu/DropdownMenu.svelte';
	import Dropdown from '$components/data-inputs/dropdown/Dropdown.svelte';
	import ToggleGroup from '$components/data-inputs/toggle-group/ToggleGroup.svelte';
	import ChartFrame from '$components/data-display/charts/ChartFrame/ChartFrame.svelte';
	import { seriesColor } from '$components/data-display/charts/chart-utils';
	import LineChart from '$components/data-display/charts/LineChart/LineChart.svelte';
	import DataTable from '$components/data-display/data-table/DataTable.svelte';
	import TagInput from '$components/data-inputs/tag-input/TagInput.svelte';
	import Switch from '$components/data-inputs/switch/Switch.svelte';
	import StatTile from '$components/data-display/stat-tile/StatTile.svelte';
	import BarChart from '$components/data-display/charts/BarChart/BarChart.svelte';
	import XIcon from 'phosphor-svelte/lib/XIcon';
	import { SvelteDate } from 'svelte/reactivity';
	import type { Granularity } from '$lib/shared/types/charts.types';

	interface Props {
		/** The buckets the user can view. */
		buckets?: { id: string; name: string }[];
	}

	const { buckets = [] }: Props = $props();

	// Placeholder choices and answers, to try the layout before any of it is wired up.
	/** Offered beside the surveys: numbers about the canvassing itself. */
	const ACTIVITY = 'activity';
	const activity = [
		{ value: 'doors', label: 'Doors knocked', total: 1284, rate: false },
		{ value: 'contacts', label: 'Contacts made', total: 412, rate: false },
		{ value: 'contact-rate', label: 'Contact rate', total: 0.32, rate: true },
		{ value: 'coverage', label: 'Coverage', total: 0.67, rate: true }
	];

	const surveys = [
		{ value: 'voter-id', label: 'Voter ID' },
		{ value: 'yard-signs', label: 'Yard Signs' }
	];
	const questions = [
		{
			value: 'vote',
			survey: 'voter-id',
			label: 'Will you vote in November?',
			description: 'Choose one',
			answers: ['Yes', 'Not sure', 'No']
		},
		{
			value: 'issue',
			survey: 'voter-id',
			label: 'What matters most to you?',
			description: 'Multiple select',
			answers: ['Housing', 'Schools', 'Roads']
		},
		{
			value: 'sign',
			survey: 'yard-signs',
			label: 'Will you display a sign?',
			description: 'Choose one',
			answers: ['Yes', 'Maybe', 'No']
		},
		{
			value: 'notes',
			survey: 'yard-signs',
			label: 'Anything else we should know?',
			description: 'Text response',
			answers: []
		}
	];
	const ranges = [
		{ value: 'all', label: 'All time' },
		{ value: '30d', label: 'The last 30 days' },
		{ value: '7d', label: 'The last 7 days' }
	];
	const filterKinds = ['List', 'Turf', 'Canvasser', 'Area on the map', 'Record attribute'];
	const sampleCounts = [248, 92, 60];
	/** For a multiple select: how many answered, and how many of them picked each option. */
	const samplePeople = 248;
	const samplePicks = [169, 126, 72];

	const views = [
		{ value: 'totals', label: 'Totals' },
		{ value: 'time', label: 'Over time' }
	];
	const intervals = [
		{ value: 'day', label: 'Day' },
		{ value: 'week', label: 'Week' },
		{ value: 'month', label: 'Month' }
	];

	// How often each word came up in the written answers, in the order the cloud shows them.
	const sampleWords: [string, number][] = [
		['fence', 9],
		['taxes', 21],
		['traffic', 34],
		['parking', 18],
		['schools', 47],
		['dogs', 6],
		['safety', 29],
		['housing', 52],
		['noise', 12],
		['parks', 25],
		['buses', 15],
		['potholes', 38],
		['moving', 5],
		['rent', 31],
		['later', 8]
	];
	const mostUses = Math.max(...sampleWords.map(([, count]) => count));

	const textViews = [
		{ value: 'cloud', label: 'Word cloud' },
		{ value: 'table', label: 'All responses' },
		{ value: 'categories', label: 'Categories' }
	];
	const responseColumns = [
		{ id: 'response', header: 'Response' },
		{ id: 'canvasser', header: 'Canvasser', nowrap: true },
		{ id: 'date', header: 'Date', nowrap: true }
	];
	const sampleResponses = [
		['The potholes on our street have been there all year.', 'Sam', '2026-12-28'],
		['Worried about rent going up again.', 'Alex', '2026-12-28'],
		['More buses on weekends, please.', 'Sam', '2026-12-27'],
		['Schools need smaller classes.', 'Jordan', '2026-12-22'],
		['Traffic by the school is not safe.', 'Alex', '2026-12-22'],
		['We may be moving in the spring.', 'Jordan', '2026-12-19'],
		['Parking is impossible after six.', 'Sam', '2026-12-15'],
		['The park lights have been out for weeks.', 'Alex', '2026-12-14'],
		['Honestly pretty happy with how things are.', 'Jordan', '2026-12-13'],
		['Concerned about speeding near the park.', 'Sam', '2026-12-11'],
		['So glad the library reopened!', 'Alex', '2026-12-10'],
		['Really woried about break-ins lately.', 'Jordan', '2026-12-09'],
		['Frustrated that nobody answers about the drains.', 'Sam', '2026-12-08'],
		['I am not calm about the speeding.', 'Alex', '2026-12-07'],
		['We are not unhappy here at all.', 'Sam', '2026-12-05']
	].map(([response, canvasser, date]) => ({ response, canvasser, date }));

	// Words that count toward a keyword. A stand-in for a real dictionary of synonyms.
	const synonyms: Record<string, string[]> = {
		worried: ['worry', 'concerned', 'concern', 'anxious', 'afraid', 'scared', 'nervous'],
		happy: ['glad', 'pleased', 'satisfied', 'content', 'great', 'love'],
		angry: ['upset', 'frustrated', 'mad', 'annoyed', 'furious'],
		safety: ['safe', 'unsafe', 'crime', 'speeding', 'danger', 'lights'],
		housing: ['rent', 'mortgage', 'evicted', 'apartment']
	};

	// Opposites of each keyword, which count when negated: "not calm" means worried.
	const antonyms: Record<string, string[]> = {
		worried: ['calm', 'relaxed', 'unconcerned'],
		happy: ['unhappy', 'sad', 'upset', 'disappointed'],
		angry: ['calm', 'happy', 'pleased'],
		safety: ['dangerous', 'risky'],
		housing: []
	};
	const negators = ['not', 'never'];
	const fillers = ['very', 'so', 'too', 'really', 'at', 'all'];

	/** The first negated opposite in a response, such as "not very calm". */
	function negation(words: string[], opposites: string[]) {
		for (let i = 0; i < words.length; i++) {
			if (!negators.includes(words[i]) && !words[i].endsWith("n't")) continue;
			let next = i + 1;
			while (fillers.includes(words[next])) next++;
			if (words[next] && opposites.some((opposite) => similar(words[next], opposite))) {
				return words.slice(i, next + 1).join(' ');
			}
		}
	}

	/** How many letters must be added, dropped or changed to turn one word into the other. */
	function distance(a: string, b: string) {
		let row = Array.from({ length: b.length + 1 }, (_, i) => i);
		for (let i = 1; i <= a.length; i++) {
			const next = [i];
			for (let j = 1; j <= b.length; j++) {
				const swap = row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
				next.push(Math.min(row[j] + 1, next[j - 1] + 1, swap));
			}
			row = next;
		}
		return row[b.length];
	}

	/** Short words must match exactly; longer ones may be one typo off. */
	const similar = (word: string, target: string) =>
		word === target || (target.length >= 5 && distance(word, target) <= 1);

	/**
	 * The responses under each keyword, then those under none. One can be in several.
	 * Strict leaves synonyms out, so only the keyword itself counts.
	 */
	function categorize(keywords: string[], strict: boolean) {
		const groups = keywords.map((keyword) => {
			const key = keyword.toLowerCase();
			const targets = [key, ...(strict ? [] : (synonyms[key] ?? []))];
			const matches = sampleResponses.flatMap((row) => {
				const words = row.response.toLowerCase().match(/[a-z']+/g) ?? [];
				const found =
					(strict ? undefined : negation(words, antonyms[key] ?? [])) ??
					words.find((word) => targets.some((target) => similar(word, target)));
				return found ? [{ ...row, found }] : [];
			});
			return { keyword, matches };
		});
		const used = new Set(groups.flatMap((group) => group.matches.map((match) => match.response)));
		const rest = sampleResponses
			.filter((row) => !used.has(row.response))
			.map((row) => ({ ...row, found: '' }));
		return [...groups, { keyword: 'Uncategorized', matches: rest }];
	}

	/** What a keyword's tooltip says it is matching. */
	function matchesFor(keyword: string, strict: boolean) {
		const key = keyword.toLowerCase();
		const words = strict
			? []
			: [...(synonyms[key] ?? []), ...(antonyms[key] ?? []).map((word) => `not ${word}`)];
		if (words.length) return `Also matches: ${words.join(', ')}`;
		return strict ? 'Strict mode: only this word' : 'No synonyms for this word';
	}

	interface Block {
		id: number;
		question: string;
		bucketId: string;
		surveyId: string;
		range: string;
		filters: string[];
		view: string;
		interval: Granularity;
		textView: string;
		keywords: string[];
		strict: boolean;
	}

	let nextId = 1;
	const newBlock = (): Block => ({
		id: nextId++,
		question: '',
		bucketId: '',
		surveyId: '',
		range: 'all',
		filters: [],
		view: 'totals',
		interval: 'day',
		textView: 'cloud',
		keywords: ['Worried', 'Happy'],
		strict: false
	});

	let blocks = $state<Block[]>([newBlock()]);

	const bucketItems = $derived(buckets.map((bucket) => ({ value: bucket.id, label: bucket.name })));

	/** Each answer's count and share of all responses, in the same colors as over time. */
	function totals(question: (typeof questions)[number]) {
		const counts = sampleCounts.slice(0, question.answers.length);
		const total = counts.reduce((sum, n) => sum + n, 0);
		return question.answers.map((answer, i) => ({
			label: answer,
			count: counts[i],
			share: counts[i] / total,
			percent: `${Math.round((counts[i] / total) * 100)}%`,
			color: seriesColor(i)
		}));
	}

	/**
	 * For a multiple select, each option's share of the people who answered, biggest first.
	 * One person can pick several, so the shares add up to more than 100%.
	 */
	function picks(question: (typeof questions)[number]) {
		return question.answers
			.map((answer, i) => ({
				label: answer,
				share: samplePicks[i] / samplePeople,
				percent: `${Math.round((samplePicks[i] / samplePeople) * 100)}%`,
				color: seriesColor(i)
			}))
			.sort((a, b) => b.share - a.share);
	}

	/** The share of each period's respondents who picked each option. */
	function pickSeries(question: (typeof questions)[number], interval: Granularity) {
		const dates = sampleDates(interval);
		return question.answers.map((answer, a) => ({
			key: answer,
			label: answer,
			points: dates.map((date, i) => ({
				date,
				value: samplePicks[a] / samplePeople + (((i * 7 + a * 5) % 11) - 5) / 100
			}))
		}));
	}

	function activitySeries(metric: (typeof activity)[number], interval: Granularity) {
		const points = sampleDates(interval).map((date, i) => ({
			date,
			value: metric.rate
				? metric.total + (((i * 7) % 11) - 5) / 100
				: Math.round(metric.total / 12) + ((i * 7) % 11) * 4 - 20
		}));
		return [{ key: metric.value, label: metric.label, points }];
	}

	/** The first day of each of the last 12 days, weeks or months, oldest first. */
	function sampleDates(interval: Granularity) {
		const today = new SvelteDate();
		return Array.from({ length: 12 }, (_, i) => {
			const back = 11 - i;
			const date = new SvelteDate(
				Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
			);
			if (interval === 'month') date.setUTCMonth(date.getUTCMonth() - back, 1);
			else if (interval === 'week') {
				date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) - back * 7);
			} else date.setUTCDate(date.getUTCDate() - back);
			return date.toISOString().slice(0, 10);
		});
	}

	/** Each answer's share of the responses in every period, so each bar adds up to 100%. */
	function chartSeries(question: (typeof questions)[number], interval: Granularity) {
		const dates = sampleDates(interval);
		const counts = dates.map((_, i) =>
			question.answers.map((_, a) => ((i * 7 + a * 5) % 11) + 8 - a * 3)
		);
		const shares = counts.map((row) => {
			const total = row.reduce((sum, n) => sum + n, 0);
			const head = row.slice(0, -1).map((n) => n / total);
			// The last share is what is left, so rounding cannot take a bar past 100%.
			return [...head, 1 - head.reduce((sum, n) => sum + n, 0)];
		});
		return question.answers.map((answer, a) => ({
			key: answer,
			label: answer,
			points: dates.map((date, i) => ({ date, value: shares[i][a] }))
		}));
	}
</script>

<PageHeader title="Create a Report" />

<div class="flex flex-col gap-6">
	{#each blocks as block (block.id)}
		{@const question = questions.find((q) => q.value === block.question)}
		{@const metric = activity.find((m) => m.value === block.question)}
		<section class="flex flex-col gap-4 rounded-lg border border-outline-subtle p-4">
			<div class="flex flex-wrap items-center gap-2 text-lg">
				<span>From</span>
				<Dropdown
					aria-label="Bucket"
					bind:value={block.bucketId}
					onValueChange={() => {
						block.surveyId = '';
						block.question = '';
					}}
					items={bucketItems}
					placeholder="a bucket"
				/>
				<Dropdown
					aria-label="Source"
					bind:value={block.surveyId}
					onValueChange={() => (block.question = '')}
					items={[
						{ value: ACTIVITY, label: 'Canvassing activity', group: 'Canvassing' },
						...surveys.map((survey) => ({ ...survey, group: 'Surveys' }))
					]}
					disabled={!block.bucketId}
					placeholder="a source"
				/>
				<span>show</span>
				<Dropdown
					aria-label="Question"
					bind:value={block.question}
					items={block.surveyId === ACTIVITY
						? activity
						: questions.filter((q) => q.survey === block.surveyId)}
					disabled={!block.surveyId}
					placeholder={block.surveyId === ACTIVITY ? 'a number' : 'a question'}
				/>
				<span>during</span>
				<Dropdown aria-label="Time range" bind:value={block.range} items={ranges} />

				{#if blocks.length > 1}
					<Button
						variant="ghost"
						iconOnly
						class="ml-auto"
						aria-label="Remove"
						onclick={() => (blocks = blocks.filter((b) => b.id !== block.id))}
					>
						<XIcon size={16} />
					</Button>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#each block.filters as filter (filter)}
					<Button
						variant="outline"
						size="sm"
						aria-label={`Remove ${filter} filter`}
						onclick={() => (block.filters = block.filters.filter((f) => f !== filter))}
					>
						{filter}: any
						<XIcon size={12} />
					</Button>
				{/each}
				<DropdownMenu
					align="start"
					items={filterKinds.map((kind) => ({
						label: kind,
						disabled: block.filters.includes(kind),
						onclick: () => block.filters.push(kind)
					}))}
				>
					+ Add filter
				</DropdownMenu>
			</div>

			{#if metric}
				{#if block.view === 'time'}
					<BarChart
						title={metric.label}
						subtitle="Canvassing activity, sample data"
						series={activitySeries(metric, block.interval)}
						granularity={block.interval}
						format={metric.rate ? 'percent' : 'number'}
					/>
				{:else}
					<StatTile
						label={metric.label}
						value={metric.total}
						format={metric.rate ? 'percent' : 'number'}
						hint="Sample data"
					/>
				{/if}
			{:else if question}
				{@const subtitle = `${surveys.find((s) => s.value === question.survey)?.label} survey, sample data`}
				{@const multiple = question.description === 'Multiple select'}
				{@const text = question.description === 'Text response'}
				{#if text && block.textView === 'table'}
					<div class="flex flex-col gap-2">
						<div>
							<h3 class="text-sm font-medium">{question.label}</h3>
							<p class="text-xs text-on-surface-subtle">{subtitle}</p>
						</div>
						<DataTable
							label={question.label}
							data={sampleResponses}
							columns={responseColumns}
							sorting
							pagination
						/>
					</div>
				{:else if text && block.textView === 'categories'}
					<div class="flex flex-col gap-3">
						<div>
							<h3 class="text-sm font-medium">{question.label}</h3>
							<p class="text-xs text-on-surface-subtle">{subtitle}</p>
						</div>
						<TagInput
							tags={block.keywords}
							placeholder="Type a keyword and press Enter"
							onchange={(tags) => (block.keywords = tags)}
							tooltip={(keyword) => matchesFor(keyword, block.strict)}
						/>
						<Switch bind:checked={block.strict}>Strict: no synonyms</Switch>
						{#each categorize(block.keywords, block.strict) as group (group.keyword)}
							<details class="rounded-md border border-outline-subtle">
								<summary
									class="grid cursor-pointer grid-cols-[8rem_minmax(0,1fr)_2rem] items-center gap-3 p-3 text-sm"
								>
									<span class="truncate font-medium">{group.keyword}</span>
									<span class="h-3 rounded-full bg-surface-container">
										<span
											class="block h-full rounded-full bg-primary"
											style:width={`${(group.matches.length / sampleResponses.length) * 100}%`}
										></span>
									</span>
									<span class="text-right text-on-surface-subtle">{group.matches.length}</span>
								</summary>
								<ul class="flex flex-col gap-2 border-t border-outline-subtle p-3 text-sm">
									{#each group.matches as match (match.response)}
										<li>
											{match.response}
											{#if match.found}
												<span class="text-xs text-on-surface-subtle">matched "{match.found}"</span>
											{/if}
										</li>
									{:else}
										<li class="text-on-surface-subtle">No responses.</li>
									{/each}
								</ul>
							</details>
						{/each}
					</div>
				{:else if text}
					<ChartFrame title={question.label} {subtitle} height={240}>
						<ul class="flex h-full flex-wrap content-center items-center justify-center gap-x-4">
							{#each sampleWords as [word, count], i (word)}
								<li
									class="leading-tight"
									style:font-size={`${0.875 + (count / mostUses) * 2.25}rem`}
									style:color={seriesColor(i % 4)}
									title={`${count} times`}
								>
									{word}
								</li>
							{/each}
						</ul>
					</ChartFrame>
				{:else if block.view === 'time' && multiple}
					<LineChart
						title={question.label}
						subtitle={`${subtitle}. Share of people who picked each, so they can pass 100%.`}
						series={pickSeries(question, block.interval)}
						granularity={block.interval}
						format="percent"
					/>
				{:else if multiple}
					{@const options = picks(question)}
					<ChartFrame title={question.label} {subtitle} height={options.length * 36 + 24}>
						<ul class="flex flex-col gap-2 text-sm">
							{#each options as option (option.label)}
								<li class="grid grid-cols-[6rem_minmax(0,1fr)_3rem] items-center gap-3">
									<span class="truncate">{option.label}</span>
									<div class="h-7 rounded-md bg-surface-container">
										<div
											class="h-full rounded-md"
											style:width={option.percent}
											style:background={option.color}
										></div>
									</div>
									<span class="text-right text-on-surface-subtle">{option.percent}</span>
								</li>
							{/each}
						</ul>
						<p class="mt-2 text-xs text-on-surface-subtle">
							{samplePeople} people, could pick several
						</p>
					</ChartFrame>
				{:else if block.view === 'time'}
					<BarChart
						title={question.label}
						{subtitle}
						series={chartSeries(question, block.interval)}
						granularity={block.interval}
						format="percent"
					/>
				{:else}
					{@const parts = totals(question)}
					<ChartFrame title={question.label} {subtitle} height={40}>
						{#snippet legend()}
							<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
								{#each parts as part (part.label)}
									<li class="flex items-center gap-1.5">
										<span class="size-3 rounded-sm" style:background={part.color}></span>
										{part.label}
										<span class="text-on-surface-subtle">{part.percent} ({part.count})</span>
									</li>
								{/each}
							</ul>
						{/snippet}

						<!-- The legend above gives the same numbers as text. -->
						<div class="flex h-full gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
							{#each parts as part (part.label)}
								<div
									style:flex-grow={part.share}
									style:background={part.color}
									title={`${part.label}: ${part.percent}`}
								></div>
							{/each}
						</div>
					</ChartFrame>
				{/if}
			{/if}

			{#if question || metric}
				{#if question?.description === 'Text response'}
					<ToggleGroup
						label="View"
						hideLabel
						items={textViews}
						bind:value={() => block.textView, (view) => view && (block.textView = view)}
					/>
				{:else}
					<div class="flex flex-wrap items-center justify-between gap-2">
						<!-- Pressing the chosen item again would clear it, so an empty value is ignored. -->
						<ToggleGroup
							label="Chart type"
							hideLabel
							items={views}
							bind:value={() => block.view, (view) => view && (block.view = view)}
						/>
						{#if block.view === 'time'}
							<ToggleGroup
								label="Responses per"
								hideLabel
								items={intervals}
								bind:value={
									() => block.interval,
									(interval) => interval && (block.interval = interval as Granularity)
								}
							/>
						{/if}
					</div>
				{/if}
			{:else}
				<p class="py-10 text-center text-sm text-on-surface-subtle">
					Pick a bucket, then what to show, to see the chart.
				</p>
			{/if}
		</section>
	{/each}

	<div>
		<Button variant="outline" onclick={() => blocks.push(newBlock())}>+ Add another</Button>
	</div>
</div>
