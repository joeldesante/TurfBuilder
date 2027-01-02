'use strict';

// CSV that opens safely in a spreadsheet, and the columns a contact export has.

/** What makes a spreadsheet read a cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Makes Excel read the file as UTF-8. */
const BOM = '\uFEFF';

/**
 * The contact data columns: the key in a database row and the header, which is the
 * name the importer reads (CONTACT_DATA_FIELDS in the app; a spec compares them).
 */
const ADDRESS_COLUMNS = [
	['latitude', 'Latitude'],
	['longitude', 'Longitude'],
	['address_line_1', 'Address line 1'],
	['address_line_2', 'Address line 2'],
	['city', 'City'],
	['state_or_region', 'State or region'],
	['postal_code', 'Postal code'],
	['country_code', 'Country code']
];

function cell(value) {
	if (value === null || value === undefined) return '';
	if (typeof value === 'boolean') return value ? 'Yes' : 'No';
	let text = String(value);
	// A leading apostrophe makes it text. Plain numbers, such as -77.1, are left alone.
	if (typeof value === 'string' && FORMULA_START.test(text) && !Number.isFinite(Number(text))) {
		text = `'${text}`;
	}
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * The last columns. The contact's entity id stays the same across its versions, so a later
 * import can match a row back to its contact. Then the id of its schema.
 */
const ID_HEADERS = ['Contact ID', 'Schema ID'];

const line = (values) => `${values.map(cell).join(',')}\r\n`;

/**
 * One column per field name, so fields of different schemas that share a name share a
 * column. `fields` are schema fields ({ id, name }) and `looseKeys` the keys contacts
 * with no schema are stored with.
 */
function fieldColumns(fields, looseKeys) {
	const columns = new Map();
	const add = (name, key) => {
		const column = columns.get(name.toLowerCase()) ?? { name, keys: [] };
		column.keys.push(key);
		columns.set(name.toLowerCase(), column);
	};
	for (const field of fields) add(field.name, field.id);
	for (const key of looseKeys) add(key, key);
	return [...columns.values()];
}

const headerLine = (columns) =>
	BOM +
	line([
		'Identifier',
		'Schema',
		...columns.map((column) => column.name),
		...ADDRESS_COLUMNS.map(([, header]) => header),
		...ID_HEADERS
	]);

function rowLine(columns, row) {
	return line([
		row.identifier,
		row.schema_name,
		...columns.map((column) => {
			const key = column.keys.find((k) => row.metadata[k] !== undefined);
			return key === undefined ? null : row.metadata[key];
		}),
		...ADDRESS_COLUMNS.map(([key]) => row[key]),
		row.id,
		row.schema_id
	]);
}

module.exports = { fieldColumns, headerLine, rowLine, ADDRESS_COLUMNS };
