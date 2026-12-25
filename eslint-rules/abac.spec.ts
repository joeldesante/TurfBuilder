import { afterAll, describe, expect, it } from 'vitest';
import { RuleTester } from 'eslint';
import ts from 'typescript-eslint';
import abac from './abac.js';

// afterAll works at runtime but is missing from the RuleTester types.
(RuleTester as unknown as { afterAll: typeof afterAll }).afterAll = afterAll;
RuleTester.describe = describe;
// RuleTester asserts with node:assert; expect() satisfies requireAssertions.
RuleTester.it = (name: string, run: () => void) => it(name, () => expect(run).not.toThrow());

const tester = new RuleTester({ languageOptions: { parser: ts.parser } });

const HANDLE = `const surveys = abacResource('survey');`;

tester.run('handle-declaration', abac.rules['handle-declaration'], {
	valid: [HANDLE, `const turfs = abacResource<'canvass'>('turf');`, `const settings = abacSystemResource('system_setting');`],
	invalid: [
		{ code: `let surveys = abacResource('survey');`, errors: 1 },
		{ code: `function f() { const surveys = abacResource('survey'); }`, errors: 1 },
		{ code: `const type = 'survey'; const surveys = abacResource(type);`, errors: 1 },
		{ code: `const surveys = abacResource('Survey');`, errors: 1 }
	]
});

tester.run('require-guard', abac.rules['require-guard'], {
	valid: [
		`${HANDLE}
		export async function deleteSurvey(userId, orgId, id) {
			await surveys.require(userId, orgId, id, 'delete');
		}`,
		`${HANDLE}
		export const readSurvey = async (userId, orgId, id) => {
			await withOrgTransaction(orgId, async () => surveys.require(userId, orgId, id, 'read'));
		};`,
		`const settings = abacSystemResource('system_setting');
		export async function readSettings(userId) { await settings.require(userId, 'read'); }`,
		`/** Builds a link. @abac-public returns no org data */
		export function surveyUrl(id) { return '/s/' + id; }`,
		`// @abac-public-file mail has no org data
		import { x } from 'y';
		export function send() {}`,
		`export async function loadRows(client: PoolClient, orgId: string) {}`,
		`${HANDLE}
		async function withSurvey(userId, orgId, id, fn) {
			await surveys.require(userId, orgId, id, 'read');
			return fn();
		}
		export function readSurveyMap(userId, orgId, id) { return withSurvey(userId, orgId, id, () => 1); }`,
		`${HANDLE}
		export function replaceSurvey(userId, orgId, id) { return updateSurvey(userId, orgId, id); }
		export async function updateSurvey(userId, orgId, id) {
			await surveys.require(userId, orgId, id, 'update');
		}`,
		`export const SCHEMA = z.object({});`
	],
	invalid: [
		{
			code: `${HANDLE}
			export async function deleteSurvey(userId, orgId, id) { await remove(id); }`,
			errors: [{ message: /deleteSurvey must call/ }]
		},
		{
			code: `/** @abac-public */
			export function surveyUrl(id) { return id; }`,
			errors: [{ message: /needs a reason/ }]
		},
		{
			code: `// @abac-public-file
			export function send() {}`,
			errors: [{ message: /needs a reason/ }, { message: /send must call/ }]
		},
		{
			code: `// @abac-public-file mail has no org data
			const surveys = abacResource('survey');
			export function send() {}`,
			errors: [{ message: /marked @abac-public-file but declares/ }]
		},
		{
			// Anywhere in the file, not only at the top.
			code: `// @abac-public-file mail has no org data
			export function send() { return abacResource('survey'); }`,
			errors: [{ message: /marked @abac-public-file but declares/ }]
		},
		{
			// require() on something that is not a handle does not count.
			code: `const other = makeThing();
			export async function f(userId, orgId, id) { await other.require(userId, orgId, id, 'read'); }`,
			errors: 1
		}
	]
});
