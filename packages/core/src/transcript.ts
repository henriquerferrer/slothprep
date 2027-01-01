import type { Turn } from "./sessions";

// Reads a pasted conversation: "Name: text" lines, the way chat apps and
// recorders write them, or a name alone on its line.

interface Line {
	speaker: string | null;
	text: string;
}
export interface Transcript {
	lines: Line[];
	/** Who speaks, most turns first. */
	speakers: { name: string; turns: number }[];
	/** A guess, when a name gives it away. */
	you: string | null;
}

const TIME = String.raw`[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?[\])]?`;
const LABEL = new RegExp(
	String.raw`^\s*(?:${TIME}\s*[-–—]?\s*)?(?:\*\*|__)?(\p{L}[\p{L}\p{N} .'’-]{0,39}?)(?:\s*${TIME})?(?:\*\*|__)?\s*:(?:\*\*|__)?(?:\s+|$)(.*)$`,
	"u",
);
const YOU = /^(you|you said|me|user|human|candidate|interviewee|i)$/i;
const THEM =
	/^(interviewer|assistant|ai|model|chatgpt|chatgpt said|claude|claude said|claude responded|gemini|gemini said|recruiter|hiring manager)$/i;

export function readTranscript(text: string): Transcript {
	const raw = text.replace(/\r\n?|[\u2028\u2029]/g, "\n").split("\n");
	const labels = raw.map((l) => LABEL.exec(l));
	const seen = new Map<string, number>();
	for (const m of labels) {
		const name = m?.[1]?.trim();
		if (name) seen.set(name, (seen.get(name) ?? 0) + 1);
	}
	const known = (n: string) => YOU.test(n) || THEM.test(n);
	// "Result:" in an answer is not a person. A person speaks more than once.
	const names = new Set(
		[...seen].filter(([n, c]) => c > 1 || known(n)).map(([n]) => n),
	);
	const lines = raw.map((line, i): Line => {
		const name = labels[i]?.[1]?.trim();
		return name && names.has(name)
			? { speaker: name, text: labels[i]?.[2] ?? "" }
			: { speaker: null, text: line };
	});
	const speakers = [...seen]
		.filter(([n]) => names.has(n))
		.map(([name, turns]) => ({ name, turns }))
		.sort((a, b) => b.turns - a.turns);
	const only = (is: RegExp) => {
		const found = speakers.filter((s) => is.test(s.name));
		return found.length === 1 ? (found[0]?.name ?? null) : null;
	};
	const other = (name: string | null) =>
		name && speakers.length === 2
			? (speakers.find((s) => s.name !== name)?.name ?? null)
			: null;
	return { lines, speakers, you: only(YOU) ?? other(only(THEM)) };
}

/** Questions and answers. Everyone who is not `you` is asking. */
export function toTurns(t: Transcript, who: { you: string }): Turn[] {
	const turns: Turn[] = [];
	let question: string[] = [];
	let answer: string[] = [];
	const close = () => {
		const turn = {
			question: question.join("\n").trim(),
			competencies: [],
			answer: answer.join("\n").trim(),
		};
		if (turn.answer) turns.push(turn);
		question = [];
		answer = [];
	};
	let into: string[] | null = null;
	for (const { speaker, text } of t.lines) {
		if (speaker === who.you) {
			if (into !== answer && answer.length > 0) answer.push("");
			into = answer;
		} else if (speaker) {
			if (answer.length > 0) {
				close();
				into = null;
			}
			if (question.length > 0) question.push("");
			into = question;
		}
		into?.push(text);
	}
	close();
	return turns;
}
