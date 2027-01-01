import type { Turn } from "./sessions";

// Reads a pasted conversation: "Name: text" lines, the way chat apps and
// recorders write them, a name alone on its line, or captions.

interface Line {
	speaker: string | null;
	text: string;
}
export interface Speaker {
	name: string;
	turns: number;
	/** Taken for a person. Otherwise it may be one, for the user to decide. */
	likely: boolean;
}
export interface Transcript {
	lines: Line[];
	/** Every label that may be a person, the likely ones and most turns first. */
	speakers: Speaker[];
	/** A guess, when a name gives it away. */
	you: string | null;
}

const CLOCK = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:\s?[ap]\.?m\b\.?)?`;
const TIME = String.raw`[[(]?${CLOCK}[\])]?`;
const DATE = String.raw`(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+)?`;
const NAME = String.raw`\p{L}[\p{L}\p{M}\p{N}_ .,'’-]{0,39}?`;
/** Next to a time it can also be a phone number. */
const CALLER = String.raw`(?:${NAME}|\+?\d[\d ()-]{5,18}\d)`;
/** Said about a speaker, such as a company: "Dana (Acme)". */
const ABOUT = String.raw`(?:\s*\([^()]{1,40}\))?`;
const STRONG = String.raw`(?:\*\*|__|\*|_)?`;

// "Name: text", with a time before or after the name. Group 1 is a bullet and
// group 2 an emphasis, which say how the line is written.
const LABEL = new RegExp(
	String.raw`^\s*([-*•]\s+)?(?:${TIME}\s*[-–—]?\s*)?(${STRONG})(${NAME})${ABOUT}(?:\s*${TIME})?${STRONG}\s*(?::${STRONG}(?:\s+|$)|：\s*)(.*)$`,
	"iu",
);
// A line that only says who speaks next.
const ALONE: [style: string, line: RegExp][] = [
	[
		"time",
		new RegExp(
			String.raw`^\s*\[?(${CALLER})\]?${ABOUT}\s*[|,-]?\s*${DATE}${TIME}\s*$`,
			"iu",
		),
	],
	[
		"bold",
		new RegExp(
			String.raw`^\s*(?:\*\*|__)(${NAME})${ABOUT}(?:\*\*|__)\s*$`,
			"iu",
		),
	],
	["heading", new RegExp(String.raw`^\s*#{1,6}\s+(${NAME})${ABOUT}\s*$`, "iu")],
	[
		"said",
		/^\s*((?:you|chatgpt|claude|gemini|copilot) (?:said|responded))\s*$/iu,
	],
];
const VOICE = /^\s*<v(?:\.[^\s>]+)*\s+([^>]+)>(.*)$/iu;
const CUE = new RegExp(String.raw`^\s*${CLOCK}\s+-->\s+${CLOCK}`, "iu");

const YOU = /^(you|you said|me|user|human|candidate|interviewee|i)$/i;
const THEM =
	/^(interviewer(?: \d+)?|assistant|ai|model|chatgpt|chatgpt said|claude|claude said|claude responded|gemini|gemini said|copilot|copilot said|recruiter|hiring manager)$/i;
/** A chat has two sides and no one else, whatever its text looks like. */
const APP =
	/^(assistant|ai|model|(chatgpt|claude|gemini|copilot)( said| responded)?)$/i;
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

interface Label {
	name: string;
	text: string;
	/** How the line is written. People are all written the same way. */
	style: string;
}

function labelOf(line: string): Label | null {
	const voice = VOICE.exec(line);
	if (voice) {
		return {
			name: voice[1]?.trim() ?? "",
			text: voice[2] ?? "",
			style: "voice",
		};
	}
	for (const [style, alone] of ALONE) {
		const name = alone.exec(line)?.[1]?.trim();
		if (name) return { name, text: "", style };
	}
	const [, bullet, strong, name, text = ""] = LABEL.exec(line) ?? [];
	if (!name) return null;
	const style = `label${bullet ? " bullet" : ""}${strong ? " strong" : ""}`;
	return { name: name.trim(), text, style };
}

/** "Dana Roe" and "Ana de la Cruz", but not "what I did". */
const looksLikeName = (name: string) =>
	name.split(/\s+/).length <= 5 &&
	!/^\p{Ll}/u.test(name) &&
	name
		.split(/\s+/)
		.every(
			(w) =>
				!/^\p{Ll}/u.test(w) ||
				/^(de|la|da|di|van|von|den|der|bin|al|el)$/.test(w),
		);

function speakersIn(labels: Label[]): Speaker[] {
	const seen = new Map<string, Label & { turns: number; asks: boolean }>();
	for (const l of labels) {
		const old = seen.get(l.name);
		const asks = /[?？]\s*$/.test(l.text);
		if (!old) seen.set(l.name, { ...l, turns: 1, asks });
		else {
			old.turns++;
			old.asks ||= asks;
		}
	}
	const known = (n: string) => YOU.test(n) || THEM.test(n);
	const all = [...seen.values()].filter(
		(l) =>
			!PART.test(l.name) &&
			(l.turns > 1 || known(l.name) || looksLikeName(l.name)),
	);
	const chat =
		all.some((l) => APP.test(l.name)) && all.some((l) => YOU.test(l.name));
	const style = (all.find((l) => known(l.name)) ?? all[0])?.style;
	const sure = all.filter(
		(l) =>
			known(l.name) ||
			(!chat &&
				l.style === style &&
				// "Latency:" in an answer is not a person. A person speaks more than
				// once, or asks something, or has a time.
				(l.turns > 1 || l.asks || style === "time" || style === "voice")),
	);
	// One question and one answer can be all there is.
	const likely = new Set(
		sure.length < 2 && !chat && all.length > 1 ? all : sure,
	);
	return all
		.map((l) => ({ name: l.name, turns: l.turns, likely: likely.has(l) }))
		.sort((a, b) => Number(b.likely) - Number(a.likely) || b.turns - a.turns);
}

export function readTranscript(
	text: string,
	/** Who spoke, when the user has said so. */
	{ people: chosen }: { people?: readonly string[] } = {},
): Transcript {
	const spelled = new Map<string, string>();
	const raw = withoutCues(
		text.replace(/\r\n?|[\u2028\u2029]/g, "\n").split("\n"),
	)
		.map((l) => l.replace(/<\/v>/gi, ""))
		.map((line) => {
			const label = labelOf(line);
			if (!label) return { line, label };
			// "me" and "Me" are one person, by the name that came first.
			const same = label.name.toLowerCase();
			if (!spelled.has(same)) spelled.set(same, label.name);
			return { line, label: { ...label, name: spelled.get(same) ?? "" } };
		});
	const speakers = speakersIn(raw.flatMap(({ label }) => label ?? []));
	const people = speakers.filter((s) =>
		chosen ? chosen.includes(s.name) : s.likely,
	);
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

/**
 * Questions and answers. Everyone who is not `you` is asking. `after` is what
 * was said after the last answer, which belongs to none.
 */
export function splitTurns(
	t: Transcript,
	who: { you: string },
): { turns: Turn[]; after: string } {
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
	const after = answer.length > 0 ? "" : question.join("\n").trim();
	close();
	return { turns, after };
}

export const toTurns = (t: Transcript, who: { you: string }): Turn[] =>
	splitTurns(t, who).turns;
