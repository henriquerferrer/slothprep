import type { Turn } from "./sessions";

// Reads a pasted conversation: "Name: text" lines, the way chat apps and
// recorders write them, a name alone on its line, or captions.

interface Line {
	speaker: string | null;
	text: string;
}
export interface Transcript {
	lines: Line[];
	/** Every label that may be a person, most turns first. */
	speakers: { name: string; turns: number }[];
	/** A guess, when a name gives it away. */
	you: string | null;
}

const CLOCK = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:\s?[ap]\.?m\b\.?)?`;
const TIME = String.raw`[[(]?${CLOCK}[\])]?`;
const NAME = String.raw`\p{L}[\p{L}\p{M}\p{N}_ .'’-]{0,39}?`;
/** Said about a speaker, such as a company: "Dana (Acme)". */
const ABOUT = String.raw`(?:\s*\([^()]{1,40}\))?`;

// "Name: text", with a time before or after the name.
const LABEL = new RegExp(
	String.raw`^\s*(?:${TIME}\s*[-–—]?\s*)?(?:\*\*|__)?(${NAME})${ABOUT}(?:\s*${TIME})?(?:\*\*|__)?\s*:(?:\*\*|__)?(?:\s+|$)(.*)$`,
	"iu",
);
// A line that only says who speaks next.
const ALONE = [
	new RegExp(
		String.raw`^\s*\[?(${NAME})\]?${ABOUT}\s*[|,-]?\s*${TIME}\s*$`,
		"iu",
	),
	new RegExp(String.raw`^\s*(?:\*\*|__)(${NAME})${ABOUT}(?:\*\*|__)\s*$`, "iu"),
	new RegExp(String.raw`^\s*#{1,6}\s+(${NAME})${ABOUT}\s*$`, "iu"),
	/^\s*((?:you|chatgpt|claude|gemini|copilot) (?:said|responded))\s*$/iu,
];
const VOICE = /^\s*<v(?:\.[^\s>]+)*\s+([^>]+)>(.*)$/iu;
const CUE = new RegExp(String.raw`^\s*${CLOCK}\s+-->\s+${CLOCK}`, "iu");

const YOU = /^(you|you said|me|user|human|candidate|interviewee|i)$/i;
const THEM =
	/^(interviewer|assistant|ai|model|chatgpt|chatgpt said|claude|claude said|claude responded|gemini|gemini said|copilot|copilot said|recruiter|hiring manager)$/i;
// What people write before a colon inside an answer.
const PART =
	/^(situation|task|action|actions|result|results|reflection|context|background|problem|challenge|solution|approach|outcome|impact|lesson|lessons|learning|learnings|example|note|notes|summary|first|second|third|finally|pros|cons|step \d+|todo|time|date)$/i;

/** Lines without what only a caption player needs. */
function withoutCues(lines: string[]): string[] {
	if (!lines.some((l) => CUE.test(l))) return lines;
	return lines.filter(
		(l, i) =>
			l.trim() !== "" &&
			!CUE.test(l) &&
			!/^\uFEFF?(WEBVTT|NOTE)\b/.test(l) &&
			// The number or id of the caption that follows.
			!(CUE.test(lines[i + 1] ?? "") && /^\s*\S+\s*$/.test(l)),
	);
}

function labelOf(line: string): { name: string; text: string } | null {
	const voice = VOICE.exec(line);
	if (voice) return { name: voice[1]?.trim() ?? "", text: voice[2] ?? "" };
	for (const alone of ALONE) {
		const name = alone.exec(line)?.[1]?.trim();
		if (name) return { name, text: "" };
	}
	const m = LABEL.exec(line);
	const name = m?.[1]?.trim();
	return name ? { name, text: m?.[2] ?? "" } : null;
}

export function readTranscript(
	text: string,
	/** Labels the user says are not people. */
	{ not = [] }: { not?: readonly string[] } = {},
): Transcript {
	const raw = withoutCues(
		text.replace(/\r\n?|[\u2028\u2029]/g, "\n").split("\n"),
	)
		.map((l) => l.replace(/<\/v>/gi, ""))
		.map((line) => ({ line, label: labelOf(line) }));
	const seen = new Map<string, number>();
	for (const { label } of raw) {
		if (label) seen.set(label.name, (seen.get(label.name) ?? 0) + 1);
	}
	const known = (n: string) => YOU.test(n) || THEM.test(n);
	// "Latency:" in an answer is not a person. A person speaks more than once,
	// unless it is all one question and one answer.
	const maybe = [...seen]
		.filter(([n]) => !PART.test(n))
		.map(([name, turns]) => ({ name, turns }));
	const often = maybe.filter((s) => s.turns > 1 || known(s.name));
	const speakers = (often.length > 1 || maybe.length < 2 ? often : maybe).sort(
		(a, b) => b.turns - a.turns,
	);
	const people = speakers.filter((s) => !not.includes(s.name));
	const names = new Set(people.map((s) => s.name));
	const lines = raw.map(
		({ line, label }): Line =>
			label && names.has(label.name)
				? { speaker: label.name, text: label.text }
				: { speaker: null, text: line },
	);
	const only = (is: RegExp) => {
		const found = people.filter((s) => is.test(s.name));
		return found.length === 1 ? (found[0]?.name ?? null) : null;
	};
	const other = (name: string | null) =>
		name && people.length === 2
			? (people.find((s) => s.name !== name)?.name ?? null)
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
