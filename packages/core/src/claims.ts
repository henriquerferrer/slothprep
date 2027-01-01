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
const MONTH =
	"(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*|spring|summer|autumn|fall|winter|early|late|q[1-4]";
const DATE = new RegExp(
	String.raw`\b(?:(?:${MONTH})\.?\s+)*(?:19|20)\d\d\b`,
	"gi",
);
const VERB =
	/\b(?:\p{L}{2,}ed|led|built|wrote|ran|won|grew|cut|made|was|were|took|set|drove|did|had|got|gave|brought|taught|sold|found|held|kept|put|spoke|beat|am|is|own|lead)\b/iu;
/** Words that say or measure something, unlike a company or a date. */
const saysSomething = (part: string) => {
	const text = part.replace(DATE, "");
	return VERB.test(text) || /\d/.test(text);
};
const amount = (part: string) => /\d/.test(part.replace(DATE, ""));

/**
 * An entry up to where it goes on to say why. Cut too early, a claim would
 * forbid things that are true, so in doubt the entry stays whole.
 */
function withoutReason(entry: string): string {
	for (const m of entry.matchAll(BREAK)) {
		const claim = entry.slice(0, m.index).trim();
		const mark = m[0].trim();
		const rest = entry.slice(m.index + m[0].length);
		if (content(claim).length < 2 || !saysSomething(claim)) continue;
		// "200 – 300 ms" and "from 5% → 0.1%"
		if (
			/^(?:[–—=-]|→)/.test(mark) &&
			/\d\D{0,4}$/.test(claim) &&
			/^\d/.test(rest)
		)
			continue;
		// A list, or "since I joined", unless a full result stands before it.
		if (
			(mark === "," || /since$/i.test(mark)) &&
			!amount(claim) &&
			mark !== ", since" &&
			mark !== ",since"
		)
			continue;
		// "(May 2019)" and "(Lumen Parcel) in Porto" belong to the claim.
		if (/^[([]/.test(mark)) {
			const inside = /^([^)\]]*)[)\]][.!]?$/.exec(rest)?.[1];
			if (!inside || !/\p{L}/u.test(inside.replace(DATE, ""))) continue;
		}
		if (/^[.!?]/.test(mark) && ABBREVIATION.test(`${claim}.`)) continue;
		// "since 2019", "since March 2021"
		if (/since$/i.test(mark) && rest.search(DATE) === 0) continue;
		return claim;
	}
	return entry;
}

const FORBIDS =
	/^(?:never|do not|don['’]t|stop) (?:say|saying|claim|claiming)(?: that)?\s*:?\s+/i;

/** The claims in career-ops' retracted-claims.md, without the reasons. */
export function parseRetracted(text: string): string[] {
	return contentLines(text).flatMap((line) => {
		const entry = line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();
		if (!entry || /^(#|\||>|-{3,})/.test(entry)) return [];
		const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)/.exec(entry)?.[1];
		const quoted = /^["“](.+?)["”]/.exec(bold ?? entry)?.[1];
		// Running text only counts as a claim when it is an entry of a list.
		const isItem = entry !== line.trim();
		const claim =
			quoted ??
			bold ??
			(isItem ? withoutReason(entry.replace(FORBIDS, "")) : "");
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
/** The words that carry meaning, cut to compare. */
export const content = (text: string) =>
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
