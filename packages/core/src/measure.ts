// Everything here is counted in code. Claude is given these numbers and never
// asked to work them out.

export const WORD = /[\p{L}\p{N}\p{M}]+(?:[.,'’-][\p{L}\p{N}\p{M}]+)*/gu;
const WORDS_PER_MINUTE = 150;

export function wordsOf(text: string): string[] {
	return text.match(WORD) ?? [];
}

export function countWords(text: string): number {
	return wordsOf(text).length;
}

/** How long a text takes to say at a normal pace. */
export function speakingSeconds(text: string): number {
	return Math.round((countWords(text) / WORDS_PER_MINUTE) * 60);
}

const FILLERS = [
	"um",
	"umm",
	"uh",
	"uhm",
	"er",
	"erm",
	"you know",
	"basically",
	"literally",
];
const HEDGES = [
	"i think",
	"i guess",
	"i feel like",
	"i suppose",
	"maybe",
	"perhaps",
	"probably",
	"sort of",
	"kind of",
	"somewhat",
	"hopefully",
];
// "What kind of error" and "that sort of thing" are not hedges.
const NOT_BEFORE =
	/\b(?:what|which|this|that|some|any|every|each|one|a|the|same|different|these|those|two|three)\s+$/;

// "Do you know how" and "as you know" are not fillers.
const KNOWS =
	/\b(?:do|did|does|if|as|what|that|when|would|should|may|might|can|let)\s$/;
const KNOWS_WHAT =
	/^\s(?:how|what|who|where|when|why|that|if|whether|the|about)\b/;
// "Phase I" is a number, and "i.e." an abbreviation.
const NUMBERED =
	/\b(?:phase|part|level|type|class|tier|stage|volume|chapter|war|grade)\s$/;

const plain = (text: string) =>
	text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phrase = (p: string) =>
	new RegExp(`(?<![\\p{L}\\p{N}])${literal(p)}(?![\\p{L}\\p{N}])`, "gu");

function countEach(text: string, phrases: readonly string[]) {
	const found: Record<string, number> = {};
	for (const p of phrases) {
		const n = [...text.matchAll(phrase(p))].filter((m) => {
			const before = text.slice(0, m.index);
			if (p === "you know") {
				const after = text.slice(m.index + p.length);
				return !KNOWS.test(before) && !KNOWS_WHAT.test(after);
			}
			return !/ of$/.test(p) || !NOT_BEFORE.test(before);
		}).length;
		if (n > 0) found[p] = n;
	}
	return found;
}

export interface AnswerMeasures {
	words: number;
	seconds: number;
	wordsPerMinute: number | null;
	fillers: Record<string, number>;
	hedges: Record<string, number>;
	i: number;
	we: number;
	/** Confidential names that were said. */
	names: string[];
}

export function measureAnswer(
	text: string,
	{ seconds, names = [] }: { seconds: number; names?: readonly string[] },
): AnswerMeasures {
	const t = plain(text);
	const words = countWords(text);
	const fillers = countEach(t, FILLERS);
	// "like" is a filler only when the speaker sets it off.
	const like = t.match(/, like,/g)?.length ?? 0;
	if (like > 0) fillers.like = like;
	const pronoun = (p: string) =>
		[...t.matchAll(phrase(p))].filter(
			(m) =>
				!NUMBERED.test(t.slice(0, m.index)) && !t.startsWith("i.e", m.index),
		).length;
	return {
		words,
		seconds,
		wordsPerMinute:
			seconds > 0 && words > 0 ? Math.round((words / seconds) * 60) : null,
		fillers,
		hedges: countEach(t, HEDGES),
		i: pronoun("i"),
		we: pronoun("we"),
		names: names.filter((n) => {
			const name = plain(n).trim();
			return name !== "" && phrase(name).test(t);
		}),
	};
}

export const total = (counts: Record<string, number>): number =>
	Object.values(counts).reduce((a, b) => a + b, 0);
