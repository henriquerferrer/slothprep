import { wordsOf } from "./measure";
import { withPlainNumbers } from "./numbers";
import { contentLines } from "./text";

// Things the user decided never to say again. Advice that Claude writes is
// checked against them in code.

// Where an entry may go on to say why: a dash, an arrow, a colon, a bracket, a
// new sentence, or a word like because.
const BREAK =
	/[,;:]?\s+(?:because|since|reason:|why:)\s|\s*(?:[–—]|→|->|=>)\s*|\s+-+\s+|[:;]\s+|,\s+|\s*[([]|[.!?][)"”*_]*\s+/giu;
const ABBREVIATION =
	/(?:^|\s)(?:M[rs]|Mrs|Dr|Prof|St|No|Inc|Ltd|vs|etc|approx|(?:\p{L}\.)*\p{L})\.$/u;
const TIME =
	/^(?:(?:early|late|the|q[1-4]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\s+)*\d/iu;

/** An entry up to where it goes on to say why. */
function withoutReason(entry: string): string {
	for (const m of entry.matchAll(BREAK)) {
		const claim = entry.slice(0, m.index).trim();
		const mark = m[0].trim();
		const rest = entry.slice(m.index + m[0].length);
		// One word on its own would forbid far more than was meant.
		if (content(claim).length < 2) continue;
		// "200 – 300 ms"
		if (/^[–—-]/.test(mark) && /\d$/.test(claim) && /^\d/.test(rest)) continue;
		// A list, unless what comes before it is already a full result.
		if (mark === "," && !/\d/.test(claim)) continue;
		// "(2019)" and "(Lumen Parcel) in Porto" belong to the claim.
		if (/^[([]/.test(mark) && !/^[^)\]]*\p{L}[^)\]]*[)\]][.!]?$/u.test(rest))
			continue;
		if (/^[.!?]/.test(mark) && ABBREVIATION.test(`${claim}.`)) continue;
		if (/since$/i.test(mark) && TIME.test(rest)) continue;
		return claim;
	}
	return entry;
}

/** The claims in career-ops' retracted-claims.md, without the reasons. */
export function parseRetracted(text: string): string[] {
	return contentLines(text).flatMap((line) => {
		const entry = line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();
		if (!entry || /^(#|\||>|-{3,})/.test(entry)) return [];
		const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)/.exec(entry)?.[1];
		const quoted = /^["“](.+?)["”]/.exec(bold ?? entry)?.[1];
		// Running text only counts as a claim when it is an entry of a list.
		const isItem = entry !== line.trim();
		const claim = quoted ?? bold ?? (isItem ? withoutReason(entry) : "");
		return claim ? [claim.trim()] : [];
	});
}

const EMPTY = new Set(
	"a an the i you he she we they it that this to of in on at by for from with and or as is was were be been have has had my your our their not do did does".split(
		" ",
	),
);
/** Enough of a word to match designed with design, and led with led. */
const stem = (word: string) => (word.length > 5 ? word.slice(0, 5) : word);
const content = (text: string) =>
	wordsOf(withPlainNumbers(text).toLowerCase())
		.filter((w) => !EMPTY.has(w))
		.map((w) => (/\d/.test(w) ? w : stem(w)));

const ENOUGH = 0.8;

/**
 * Whether a text makes a claim, in these or similar words. It errs on the side
 * of yes: a line too few costs less than a claim the user took back.
 */
export function makesClaim(text: string, claim: string): boolean {
	const needed = [...new Set(content(claim))];
	if (needed.length === 0) return false;
	const has = new Set(content(text));
	const found = needed.filter((w) => has.has(w));
	return (
		found.length / needed.length >= ENOUGH &&
		needed.every((w) => !/\d/.test(w) || has.has(w))
	);
}

const NOT =
	/\b(?:not|never|nobody|no one|without|rather than|instead of)\b|n['’]t\b/i;
const NOT_ONLY = /\b(?:not|n['’]t)\s+(?:only|just)\b/i;
const ME = /\b(?:i|me|my|we|our)\b/i;
const OTHERS =
	/\b(?:someone|somebody|another|others?|they|he|she|colleagues?|team|predecessor)\b/i;

/** Whether two texts are about the same thing, by any word but a number. */
export function related(a: string, b: string): boolean {
	const words = new Set(content(a).filter((w) => !/\d/.test(w)));
	return content(b).some((w) => words.has(w));
}

/**
 * Whether someone makes a claim about themselves in what they say. Unlike
 * advice, which is refused when in doubt, this leaves out saying the opposite
 * or that somebody else did it.
 */
export function claimedIn(text: string, claim: string): boolean {
	const asserts = (part: string) => {
		if (!makesClaim(part, claim)) return false;
		const denied = NOT.test(part) && !NOT_ONLY.test(part) && !NOT.test(claim);
		const theirs = ME.test(claim) && OTHERS.test(part) && !ME.test(part);
		return !denied && !theirs;
	};
	return text.split(/(?<=[.!?])\s+|\n+/).some((sentence) => {
		const parts = sentence.split(/[,;:]\s+|\s+but\s+|\s[–—]\s/);
		const whole = parts.filter((p) => makesClaim(p, claim));
		// Spread over the sentence, it can only be judged as a whole.
		return whole.length > 0 ? whole.some(asserts) : asserts(sentence);
	});
}
