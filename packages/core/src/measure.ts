// Everything here is counted in code. Claude is given these numbers and never
// asked to work them out.

const WORD = /[\p{L}\p{N}]+(?:[.,'’-][\p{L}\p{N}]+)*/gu;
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
