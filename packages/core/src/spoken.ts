// What goes to and comes from the speech program. Apart from voice.ts because
// the browser needs it and must not get node:child_process.

import { speakingSeconds } from "./measure";

/** Samples per second of what it says. 16 bit, mono, like what it hears. */
export const SPEECH_RATE = 24_000;
export const HEARING_RATE = 16_000;

/** A word and when it was said, in seconds from the start of the answer. */
export type HeardWord = [word: string, start: number, end: number];

export const textOfWords = (words: readonly HeardWord[]): string =>
	words.map(([w]) => w).join(" ");

export interface Said {
	text: string;
	/** From the first word to the last. Null when nothing of it was spoken. */
	seconds: number | null;
}

/** Adds what is being said now to what was there before. */
export function joinSaid(
	before: Said,
	heard: { words: readonly HeardWord[]; seconds: number },
): Said {
	if (heard.words.length === 0) return before;
	return {
		text: [before.text.trim(), textOfWords(heard.words)]
			.filter(Boolean)
			.join(" "),
		seconds: (before.seconds ?? speakingSeconds(before.text)) + heard.seconds,
	};
}

/** How long a text takes that was said and then corrected or typed on. */
export function secondsWith(said: Said, text: string): number | null {
	if (said.seconds === null || !text.trim()) return null;
	const more = speakingSeconds(text) - speakingSeconds(said.text);
	return said.seconds + Math.max(0, more);
}

const ABBREVIATION =
	/(?:^|\s)(?:mr|mrs|ms|dr|prof|st|vs|etc|e\.g|i\.e|approx|no|[a-z])\.$/i;
/** Shorter ones are said together with the next: "Hi. I am …". */
const SHORT = 3;

/**
 * Cuts text that is still being written into sentences, so the first can be
 * said while the rest is on its way.
 */
export function sentenceStream(onSentence: (sentence: string) => void) {
	let held = "";
	const say = (end: number) => {
		const sentence = held.slice(0, end).trim();
		held = held.slice(end);
		if (sentence) onSentence(sentence);
	};
	return {
		push(part: string) {
			held += part;
			const ends = /[.!?…]["'”’)]*(?=\s)|\n/g;
			for (let m = ends.exec(held); m; m = ends.exec(held)) {
				const end = m.index + m[0].length;
				const before = held.slice(0, end);
				if (
					m[0] !== "\n" &&
					(ABBREVIATION.test(before) ||
						before.trim().split(/\s+/).length < SHORT)
				) {
					continue;
				}
				say(end);
				ends.lastIndex = 0;
			}
		},
		end: () => say(held.length),
	};
}

/** From `at` seconds on, this slide was shown. */
export interface SlideMark {
	slide: number;
	at: number;
}

/** What was said to each slide. `end` is when the recording stopped. */
export function bySlide(
	words: readonly HeardWord[],
	marks: readonly SlideMark[],
	end: number,
): { slide: number; text: string; seconds: number }[] {
	return marks.map(({ slide, at }, i) => {
		const until = marks[i + 1]?.at ?? Number.POSITIVE_INFINITY;
		const own = words.filter(([, from, to]) => {
			const middle = (from + to) / 2;
			return (middle >= at || i === 0) && middle < until;
		});
		return {
			slide,
			text: textOfWords(own),
			seconds: Math.max(0, Math.min(until, Math.max(end, at)) - at),
		};
	});
}
