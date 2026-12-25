import type { z } from 'zod';
import type { SurveyResultsQuerySchema } from '$lib/server/services/reporting/insights.service';

export type SurveyResultsQuery = z.infer<typeof SurveyResultsQuerySchema>;

export interface SurveyResultLocation {
	id: string;
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	latitude: number;
	longitude: number;
	questions: {
		id: string;
		text: string;
		type: string;
		choices: string[];
		orderIndex: number;
		responses: { value: string; respondedAt: string; respondedBy: string | null }[];
	}[];
}

export interface ResponseRow {
	location_key: string;
	name: string | null;
	address_line_1: string | null;
	city: string | null;
	latitude: number | null;
	longitude: number | null;
	question_id: string;
	question_text: string;
	question_type: string;
	choices: string[];
	order_index: number;
	response_value: string | null;
	responded_at: string;
	responded_by: string | null;
}
