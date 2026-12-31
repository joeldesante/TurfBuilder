import type { Granularity } from '$lib/shared/types/charts.types';

export type ReportMetric = 'doors' | 'contacts' | 'contact-rate' | 'coverage';

/** What one report card asks for: a survey question's answers, or a canvassing number. */
export interface ReportQuery {
	subject: { questionId: string } | { metric: ReportMetric };
	/** The first and last day to count, as YYYY-MM-DD (UTC). Open ended when absent. */
	from?: string | null;
	to?: string | null;
	interval: Granularity;
	listId?: string | null;
	turfId?: string | null;
	canvasserId?: string | null;
}

export interface ChoiceReport {
	kind: 'choices';
	/** A multiple select: one respondent can be counted under several answers. */
	multiple: boolean;
	/** The question's choices, then any other answer found in the data. */
	answers: string[];
	respondents: number;
	/** How many picked each answer, in the order of `answers`. */
	counts: number[];
	/** The same, per day, week or month, oldest first. */
	periods: { date: string; respondents: number; counts: number[] }[];
}

export interface TextReport {
	kind: 'text';
	/** Every response, including any past the ones sent. */
	total: number;
	/** The newest responses. */
	responses: { response: string; canvasser: string; date: string }[];
}

export interface ActivityReport {
	kind: 'activity';
	/** A count, or a share from 0 to 1 for the rate and coverage. */
	total: number;
	periods: { date: string; value: number }[];
}

export type Report = ChoiceReport | TextReport | ActivityReport;

export interface ReportResult {
	report: Report;
	/** Everyone who has canvassed in the bucket, to filter by. */
	canvassers: { id: string; name: string }[];
}
