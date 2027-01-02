const VARIABLE = /\{\{(\w+)\}\}/g;

const HTML_ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

/** Fills the {{variables}} of plain text, such as a subject. Unknown variables become empty. */
export function fillTemplate(text: string, variables: Record<string, string>): string {
	return text.replace(VARIABLE, (_, key: string) => variables[key] ?? '');
}

/**
 * Fills the {{variables}} of an HTML body. Values are escaped, in text and in
 * quoted attributes alike: some, such as a person's name, are typed by people
 * who should not be able to add markup to our emails.
 */
export function fillHtmlTemplate(html: string, variables: Record<string, string>): string {
	return html.replace(VARIABLE, (_, key: string) =>
		(variables[key] ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
	);
}

/** The distinct {{variables}} a piece of template text uses, in order of first use. */
export function templateVariables(text: string): string[] {
	return [...new Set([...text.matchAll(VARIABLE)].map((match) => match[1]))];
}

/** Variables used in any of the texts that the template does not provide. They would send as blanks. */
export function unknownVariables(texts: string[], allowed: string[]): string[] {
	return [...new Set(texts.flatMap(templateVariables))].filter((name) => !allowed.includes(name));
}
