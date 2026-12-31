/** How written survey answers are counted into a word cloud and grouped by keyword. */

const STOP_WORDS = new Set(
	(
		'a about after all also am an and any are as at be because been but by can did do does for from ' +
		'get got had has have he her here him his how i if in into is it its just me more my no not of on ' +
		'one or our out over she so some than that the their them then there they this to too up us very ' +
		'was we were what when where which who why will with would you your'
	).split(' ')
);

// Words that count toward a keyword. A stand-in for a real dictionary of synonyms.
const SYNONYMS: Record<string, string[]> = {
	worried: ['worry', 'concerned', 'concern', 'anxious', 'afraid', 'scared', 'nervous'],
	happy: ['glad', 'pleased', 'satisfied', 'content', 'great', 'love'],
	angry: ['upset', 'frustrated', 'mad', 'annoyed', 'furious'],
	safety: ['safe', 'unsafe', 'crime', 'speeding', 'danger', 'lights'],
	housing: ['rent', 'mortgage', 'evicted', 'apartment']
};

// Opposites of each keyword, which count when negated: "not calm" means worried.
const ANTONYMS: Record<string, string[]> = {
	worried: ['calm', 'relaxed', 'unconcerned'],
	happy: ['unhappy', 'sad', 'upset', 'disappointed'],
	angry: ['calm', 'happy', 'pleased'],
	safety: ['dangerous', 'risky']
};

const NEGATORS = ['not', 'never'];
const FILLERS = ['very', 'so', 'too', 'really', 'at', 'all'];

function wordsIn(text: string): string[] {
	return (
		text
			.toLowerCase()
			.replace(/’/g, "'")
			.match(/\p{L}[\p{L}']*/gu) ?? []
	);
}

/** The words used most across the responses, most used first, leaving out filler words. */
export function wordCounts(responses: string[], limit = 30): [string, number][] {
	const counts = new Map<string, number>();
	for (const word of responses.flatMap(wordsIn)) {
		if (word.length < 3 || STOP_WORDS.has(word)) continue;
		counts.set(word, (counts.get(word) ?? 0) + 1);
	}
	return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

/** How many letters must be added, dropped or changed to turn one word into the other. */
function distance(a: string, b: string) {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) {
			const swap = row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
			next.push(Math.min(row[j] + 1, next[j - 1] + 1, swap));
		}
		row = next;
	}
	return row[b.length];
}

/** Short words must match exactly; longer ones may be one typo off. */
function similar(word: string, target: string) {
	return word === target || (target.length >= 5 && distance(word, target) <= 1);
}

/** The first negated opposite in a response, such as "not very calm". */
function negation(words: string[], opposites: string[]) {
	for (let i = 0; i < words.length; i++) {
		if (!NEGATORS.includes(words[i]) && !words[i].endsWith("n't")) continue;
		let next = i + 1;
		while (FILLERS.includes(words[next])) next++;
		if (words[next] && opposites.some((opposite) => similar(words[next], opposite))) {
			return words.slice(i, next + 1).join(' ');
		}
	}
}

/**
 * The responses under each keyword, each with what matched, then those under
 * none. One can be in several. Strict leaves synonyms and negated opposites out.
 */
export function categorize<T extends { response: string }>(
	rows: T[],
	keywords: string[],
	strict: boolean
): { keyword: string; matches: (T & { found: string })[] }[] {
	const used = new Set<T>();
	const groups = keywords.map((keyword) => {
		const key = keyword.toLowerCase();
		const targets = [key, ...(strict ? [] : (SYNONYMS[key] ?? []))];
		const matches = rows.flatMap((row) => {
			const words = wordsIn(row.response);
			const found =
				(strict ? undefined : negation(words, ANTONYMS[key] ?? [])) ??
				words.find((word) => targets.some((target) => similar(word, target)));
			if (!found) return [];
			used.add(row);
			return [{ ...row, found }];
		});
		return { keyword, matches };
	});
	const rest = rows.filter((row) => !used.has(row)).map((row) => ({ ...row, found: '' }));
	return [...groups, { keyword: 'Uncategorized', matches: rest }];
}

/** What a keyword's tooltip says it is matching. */
export function matchesFor(keyword: string, strict: boolean): string {
	const key = keyword.toLowerCase();
	const words = strict
		? []
		: [...(SYNONYMS[key] ?? []), ...(ANTONYMS[key] ?? []).map((word) => `not ${word}`)];
	if (words.length) return `Also matches: ${words.join(', ')}`;
	return strict ? 'Strict mode: only this word' : 'No synonyms for this word';
}
