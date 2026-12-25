import { error } from '@sveltejs/kit';
import { parseId } from '$lib/server/services/access/list-access.service';
import { getSurvey, listSurveyQuestions } from '$lib/server/services/canvassing/surveys.service';

export async function load({ params, locals, parent }) {
	if (!locals.user) throw error(401, 'Unauthorized');

	const userId = locals.user.id;
	const surveyId = parseId(params.id, 'survey');

	const [{ bucket }, survey, questions] = await Promise.all([
		parent(),
		getSurvey(userId, surveyId),
		listSurveyQuestions(userId, surveyId)
	]);

	// The URL names the bucket too; a survey from another bucket is not this page's.
	if (survey.bucket_id !== bucket.id) throw error(404, 'Survey not found.');

	return {
		survey,
		questions: questions.map((q, i) => ({
			db_id: q.id,
			type: q.question_type,
			text: q.question_text,
			choices: q.choices ?? [],
			index: i
		}))
	};
}
