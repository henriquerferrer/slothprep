import { wordsOf } from "./measure";

// A model can quote something nobody said. Only what the candidate said, word
// for word, is kept. Case, spacing and punctuation may differ.

export interface Quote {
	/** Counted from 1. */
	question: number;
	text: string;
}

const MIN_WORDS = 3;
const plain = (text: string) =>
	wordsOf(text.normalize("NFKC"))
		.map((w) => w.toLowerCase().replace(/[’‘]/g, "'"))
		.join(" ");

/**
 * The quote as it may be shown, pointing at the answer it is from, or null if
 * the candidate did not say it.
 */
export function verifyQuote(
	quote: Quote,
	answers: readonly string[],
): Quote | null {
	const said = plain(quote.text);
	if (!said) return null;
	const isIn = (answer: string | undefined) => {
		const all = plain(answer ?? "");
		// A short quote only counts when it is the whole answer.
		return said.split(" ").length < MIN_WORDS
			? all === said
			: ` ${all} `.includes(` ${said} `);
	};
	if (isIn(answers[quote.question - 1])) return quote;
	const other = answers.findIndex(isIn);
	return other === -1 ? null : { ...quote, question: other + 1 };
}
