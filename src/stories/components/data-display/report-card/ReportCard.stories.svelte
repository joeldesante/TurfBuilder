<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ReportCard from './ReportCard.svelte';
	import type { ReportSource } from '$lib/client/report-source';

	const source: ReportSource = {
		surveys: async () => [{ id: 's1', name: 'Voter ID' }],
		questions: async () => [{ id: 'q1', question_text: 'Will you vote?', question_type: 'radio' }],
		lists: async () => [{ id: 'l1', name: 'Downtown' }],
		turfs: async () => [{ id: 't1', code: 'ABC123' }],
		report: async () => ({
			report: {
				kind: 'choices',
				multiple: false,
				answers: ['Yes', 'No'],
				respondents: 40,
				counts: [30, 10],
				periods: []
			},
			canvassers: []
		})
	};

	const { Story } = defineMeta({
		title: 'Components/Data Display/ReportCard',
		component: ReportCard
	});
</script>

<Story name="Default" args={{ buckets: [{ id: 'b1', name: 'Registered Voters' }], source }} />
