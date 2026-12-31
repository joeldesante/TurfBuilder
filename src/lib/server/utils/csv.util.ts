/**
 * Writes CSV that opens safely in a spreadsheet. Starts with a byte order mark
 * so Excel reads it as UTF-8.
 */

/** A value of one cell. Null and undefined are empty. */
export type CsvValue = string | number | boolean | null | undefined;

/** What makes a spreadsheet read a cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: CsvValue): string {
	if (value === null || value === undefined) return '';
	if (typeof value === 'boolean') return value ? 'Yes' : 'No';
	let text = String(value);
	// A leading apostrophe makes it text. Plain numbers, such as -77.1, are left alone.
	if (typeof value === 'string' && FORMULA_START.test(text) && !Number.isFinite(Number(text))) {
		text = `'${text}`;
	}
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(headers: string[], rows: CsvValue[][]): string {
	const lines = [headers, ...rows].map((row) => row.map(cell).join(','));
	return `\uFEFF${lines.join('\r\n')}\r\n`;
}
