import { WORD } from "./measure";

// A model can quote something nobody said. Only what the candidate said, word
// for word, is kept. Case, spacing and punctuation may differ, so what is shown
// is always cut from the answer and never the model's version.

export interface Quote {
	/** Counted from 1. */
	question: number;
	text: string;
}

const MIN_WORDS = 3;

const tokens = (text: string) =>
	[...text.matchAll(WORD)].map((m) => ({
		word: m[0].normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'"),
		start: m.index,
		end: m.index + m[0].length,
	}));

/** The passage of `text` with the words of `quote`, or null. */
function find(quote: string, text: string): string | null {
	const want = tokens(quote);
	const have = tokens(text);
	// A few words prove nothing, unless they are all there is.
	if (want.length === 0) return null;
	if (want.length < MIN_WORDS && want.length !== have.length) return null;
	const at = have.findIndex((_, i) =>
		want.every((w, j) => have[i + j]?.word === w.word),
	);
	const first = have[at];
	const last = have[at + want.length - 1];
	if (!first || !last) return null;
	// A sign or a currency belongs to its number.
	const before = /[\p{Sc}+\-−–~<>≈]+$/u.exec(text.slice(0, first.start))?.[0];
	const after = /^[%‰°\p{Sc}]+/u.exec(text.slice(last.end))?.[0];
	return text
		.slice(first.start - (before?.length ?? 0), last.end + (after?.length ?? 0))
		.replace(/\s+/g, " ");
}

/** Whether a text has these words in this order. */
export const occursIn = (quote: string, text: string): boolean =>
	tokens(quote).length >= MIN_WORDS && find(quote, text) !== null;

/**
 * The quote as it may be shown, pointing at the answer it is from, or null if
 * the candidate did not say it.
 */
export function verifyQuote(
	quote: Quote,
	answers: readonly string[],
): Quote | null {
	const order = [quote.question - 1, ...answers.keys()];
	for (const i of order) {
		const text = find(quote.text, answers[i] ?? "");
		if (text) return { question: i + 1, text };
	}
	return null;
}

/** In any kind of quotation marks. An apostrophe inside a word is not one. */
const QUOTED =
	/["“”„«]([^"“”„«»]+)["“”»]|(?<![\p{L}\p{N}])['‘]((?:[^'‘’]|['’](?=\p{L}))+)['’](?!\p{L})/gu;
const COUNT = /\b\d+\s+(?:fillers?|filler words|hedges?|hedge words|words)\b/gi;

/** Cut where a new sentence starts, never inside a quote. */
function sentencesOf(text: string): string[] {
	const plain = text.replace(QUOTED, (q) => {
		const end = /[.!?…]['"”’»]$/.test(q) ? "." : "x";
		return `${"X".repeat(q.length - 1)}${end}`;
	});
	const out: string[] = [];
	let from = 0;
	for (const m of plain.matchAll(/(?<=[.!?…][)\]]?)\s+(?!\p{Ll})/gu)) {
		out.push(text.slice(from, m.index));
		from = m.index + m[0].length;
	}
	out.push(text.slice(from));
	return out;
}

/**
 * Free text without the sentences that quote something nobody said or give a
 * count that was not asked for. `dropped` is how many were left out.
 */
export function checkedText(
	text: string,
	/** What may be quoted, in all sentences or in this one. */
	sources: readonly string[] | ((sentence: string) => readonly string[]),
): { text: string; dropped: number } {
	const sentences = sentencesOf(text);
	const kept = sentences.filter((s) => {
		const said = typeof sources === "function" ? sources(s) : sources;
		return (
			[...s.matchAll(QUOTED)].every(
				([, double, single]) =>
					tokens(double ?? single ?? "").length < MIN_WORDS ||
					said.some((a) => occursIn(double ?? single ?? "", a)),
			) &&
			(s.match(COUNT) ?? []).every((c) =>
				said.some((a) => a.toLowerCase().includes(c.toLowerCase())),
			)
		);
	});
	return { text: kept.join(" "), dropped: sentences.length - kept.length };
}
