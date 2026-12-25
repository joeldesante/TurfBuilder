<script lang="ts">
	import { cn } from '$lib/shared/utils/cn.util';
	import { joinChoices, splitChoices } from '$lib/shared/utils/survey-answer.util';
	import SurveyAnswerOption from '../survey-answer-option/SurveyAnswerOption.svelte';
	import Textarea from '../textarea/Textarea.svelte';

	type QuestionType = 'radio' | 'check' | 'text';

	interface Props {
		questionNumber: number;
		questionText: string;
		questionType: QuestionType;
		choices?: string[];
		value?: string;
		disabled?: boolean;
		class?: string;
		[key: string]: unknown;
	}

	let {
		questionNumber,
		questionText,
		questionType,
		choices = [],
		value = $bindable(''),
		disabled = false,
		class: className = '',
		...restProps
	}: Props = $props();

	let radioName = `survey-q-${questionNumber}`;

	let selectedCheckboxes = $derived(questionType === 'check' ? splitChoices(value) : []);

	function handleRadioChange(choice: string) {
		if (disabled) return;
		value = choice;
	}

	function handleCheckboxChange(choice: string) {
		if (disabled) return;
		const current = splitChoices(value);
		if (current.includes(choice)) {
			value = joinChoices(current.filter((c) => c !== choice));
		} else {
			value = joinChoices([...current, choice]);
		}
	}

	let computedClass = $derived(cn('flex flex-col gap-3', className));
</script>

<div class={computedClass} {...restProps}>
	<p class="text-lg font-medium text-on-surface">
		<span class="font-semibold">{questionNumber}.</span>
		{questionText}
	</p>

	{#if questionType === 'radio'}
		<div class="flex flex-col gap-2" role="radiogroup" aria-label={questionText}>
			{#each choices as choice (choice)}
				<SurveyAnswerOption
					type="radio"
					label={choice}
					name={radioName}
					value={choice}
					selected={value === choice}
					{disabled}
					onchange={() => handleRadioChange(choice)}
				/>
			{/each}
		</div>
		{#if value && !disabled}
			<button
				type="button"
				class="self-start text-sm text-on-surface-subtle underline hover:text-on-surface"
				onclick={() => (value = '')}
			>
				Clear selection
			</button>
		{/if}
	{:else if questionType === 'check'}
		<div class="flex flex-col gap-2" role="group" aria-label={questionText}>
			{#each choices as choice (choice)}
				<SurveyAnswerOption
					type="checkbox"
					label={choice}
					value={choice}
					selected={selectedCheckboxes.includes(choice)}
					{disabled}
					onchange={() => handleCheckboxChange(choice)}
				/>
			{/each}
		</div>
	{:else}
		<Textarea
			bind:value
			placeholder="Enter your response..."
			rows={3}
			{disabled}
			aria-label={questionText}
		/>
	{/if}
</div>
