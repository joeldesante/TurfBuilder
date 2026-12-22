export interface Survey {
	id: string;
	bucket_id: string;
	name: string;
	description: string | null;
	updated_at: string;
}

export interface SurveyInput {
	name: string;
	description?: string | null;
}

export interface QuestionInput {
	/** Present to update an existing question; absent to create one. */
	id?: string;
	question_text: string;
	question_type: 'text' | 'radio' | 'check';
	choices: string[];
}

export interface SurveyQuestion {
	id: string;
	survey_id: string;
	question_text: string;
	/** `text`, `radio` (choose one), or `check` (choose many). */
	question_type: string;
	order_index: number;
	choices: string[];
}
