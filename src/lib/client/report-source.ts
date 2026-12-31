import { api } from '$lib/client/api';
import type { ReportQuery, ReportResult } from '$lib/shared/types/reports.types';

/** Where a report card gets its choices and data; replaced in stories and tests. */
export interface ReportSource {
	surveys(bucketId: string): Promise<{ id: string; name: string }[]>;
	questions(
		surveyId: string
	): Promise<{ id: string; question_text: string; question_type: string }[]>;
	lists(bucketId: string): Promise<{ id: string; name: string }[]>;
	turfs(listId: string): Promise<{ id: string; code: string }[]>;
	report(bucketId: string, query: ReportQuery): Promise<ReportResult>;
}

export const apiReportSource: ReportSource = {
	surveys: (bucketId) => api(`/buckets/${bucketId}/surveys`),
	questions: (surveyId) => api(`/surveys/${surveyId}/questions`),
	lists: (bucketId) => api(`/buckets/${bucketId}/lists`),
	turfs: (listId) => api(`/lists/${listId}/turfs`),
	report: (bucketId, { subject, from, to, interval, listId, turfId, canvasserId }) => {
		const params = new URLSearchParams({ interval });
		if (from) params.set('from', from);
		if (to) params.set('to', to);
		if ('metric' in subject) params.set('metric', subject.metric);
		else params.set('question', subject.questionId);
		if (listId) params.set('list', listId);
		if (turfId) params.set('turf', turfId);
		if (canvasserId) params.set('canvasser', canvasserId);
		return api(`/buckets/${bucketId}/report?${params}`);
	}
};
