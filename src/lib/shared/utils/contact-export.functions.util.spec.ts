import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { CONTACT_DATA_FIELDS } from './contact-data-fields.util';

const require = createRequire(import.meta.url);
const {
	fieldColumns,
	headerLine,
	rowLine,
	ADDRESS_COLUMNS
} = require('../../../../functions/packages/exports/export-contacts/csv.js');

describe('the contact export function CSV', () => {
	it('names the address columns as the importer does', () => {
		expect(Object.fromEntries(ADDRESS_COLUMNS)).toEqual(
			Object.fromEntries(
				CONTACT_DATA_FIELDS.filter((f) => f.key !== 'contact_id').map((f) => [f.key, f.name])
			)
		);
	});

	it('shares a column between fields of the same name', () => {
		const columns = fieldColumns(
			[
				{ id: 'a', name: 'Name' },
				{ id: 'b', name: 'name' }
			],
			['note']
		);

		expect(headerLine(columns)).toContain('Identifier,Schema,Name,note,Latitude');
		expect(headerLine(columns)).toMatch(/,Country code,Contact ID,Schema ID\r\n$/);
		expect(
			rowLine(columns, { id: 'c1', schema_id: 's1', metadata: { b: 'Ada' }, identifier: 'Ada' })
		).toBe('Ada,,Ada,,,,,,,,,,c1,s1\r\n');
	});

	it('quotes, and stops text from being read as a formula', () => {
		const columns = fieldColumns([{ id: 'a', name: 'A' }], []);
		const row = { metadata: { a: '=1+1' }, identifier: 'x,y', longitude: -77.1 };

		expect(rowLine(columns, row)).toBe(`"x,y",,'=1+1,,-77.1,,,,,,,,\r\n`);
	});
});
