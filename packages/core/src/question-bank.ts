import { makesClaim } from "./claims";
import { wordsOf } from "./measure";
import type { Session } from "./sessions";
import {
	contentLines,
	isTableRow,
	singleLine,
	slugify,
	tableCells,
} from "./text";

// interview-prep/question-bank.md: questions and how the last answer went.
// career-ops gives it no fixed form and people write in it, so this reads what
// it can. A change touches one mark, and only where it is clear which one is
// meant: a mark too few is better than a file someone has to repair.

export const QUESTION_BANK = "interview-prep/question-bank.md";

export type BankStatus = "good" | "partly" | "gap";
const MARK: Record<BankStatus, string> = {
	good: "✅",
	partly: "🟡",
	gap: "🔴",
};
const ANY_MARK = /🔴|🟡|✅|🟢/gu;
const statusOf = (text: string): BankStatus | null => {
	const [mark] = text.match(ANY_MARK) ?? [];
	if (!mark) return null;
	return mark === "🔴" ? "gap" : mark === "🟡" ? "partly" : "good";
};

export interface BankQuestion {
	question: string;
	/** Null when nobody has judged an answer to it yet. */
	status: BankStatus | null;
	note: string;
	/** The headings it stands under. */
	heading: string;
	/** From 0. */
	line: number;
}

const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const DASH = "(?:[—–]|--?)";
// "Status: 🔴 Gap", as in career-ops' own examples.
const STATUS_WORD = "(?:gap|partial|partly|solid|good|weak)";
const STATUS = new RegExp(
	`\\s*[,;—–-]?\\s*\\bstatus:\\s*${STATUS_WORD}?\\s*(?=$|[,;.—–])`,
	"i",
);
/** Without marks and bold, as it is read. */
export const plainText = (text: string) =>
	text
		.replace(ANY_MARK, "")
		.replace(/\*\*|__/g, "")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^Q(?:uestion)?\s*\d*\s*:\s*/i, "")
		.replace(STATUS, "");

// The note stands after a dash, or after the question mark.
const SPLITS = [
	new RegExp(`^(.*?\\?["”’')\\]]*)\\s+${DASH}\\s+(.*)$`, "u"),
	/^(.*\?["”’')\]]*)\s*(.*)$/u,
	// "2019 – 2021" is one thing.
	new RegExp(`^(.*?\\S)\\s+${DASH}\\s+(?!\\d)(.*)$`, "u"),
];
function split(text: string): { question: string; note: string } {
	for (const re of SPLITS) {
		const m = re.exec(text);
		if (m) {
			const note = (m[2] ?? "").replace(/^\((.*)\)\.?$/, "$1");
			return { question: m[1] ?? "", note };
		}
	}
	return { question: text, note: "" };
}

const REQUEST =
	/^(?:please )?(?:tell (?:me|us) (?!if\b|when\b)|(?:describe|explain|imagine|design|build|implement|write)\b|(?:walk|talk|take) (?:me|us) through\b|give (?:me|us) an? (?:example|overview|summary|idea)\b)/i;
/** A legend like "🔴 gap" has a mark too, but asks nothing. */
const asks = (question: string, marked: boolean) =>
	question.includes("?") ||
	(marked && (wordsOf(question).length >= 4 || REQUEST.test(question)));

/** The heading that line `i` is, unless it is a question. */
function titleAt(content: readonly string[], i: number) {
	const line = (content[i] ?? "").replace(/^\uFEFF/, "");
	const found = (level: number, text: string) =>
		text && !text.includes("?") ? { level, text: plainText(text) } : null;
	const m = HEADING.exec(line);
	if (m) return found(m[1]?.length ?? 1, m[2] ?? "");
	if (!line.trim() || ITEM.test(line) || isTableRow(line)) return null;
	const under = content[i + 1] ?? "";
	if (/^=+\s*$/.test(under)) return found(1, line);
	if (/^-{2,}\s*$/.test(under)) return found(2, line);
	const bold = /^\*\*([^*]+)\*\*:?\s*$/.exec(line)?.[1];
	return bold ? found(7, bold) : null;
}

const SEPARATOR = /^\s*\|?(?:\s*:?-+:?\s*\|)+/;
const OWN_TITLE = /^(?:(?:my|interview) )*(?:question bank|bank|questions)$/i;

export function parseQuestionBank(text: string): BankQuestion[] {
	const path: string[] = [];
	const content = contentLines(text);
	return content.flatMap((line, i): BankQuestion[] => {
		const title = titleAt(content, i);
		if (title) {
			path.length = Math.min(path.length, title.level - 1);
			path[title.level - 1] = title.text;
			return [];
		}
		const status = statusOf(line);
		const entry = (question: string, note: string) => ({
			question,
			status,
			note,
			heading: path.filter((h) => h && !OWN_TITLE.test(h)).join(", "),
			line: i,
		});
		if (isTableRow(line)) {
			if (SEPARATOR.test(content[i + 1] ?? "")) return [];
			const cells = tableCells(line).map(plainText);
			const at = [false, status !== null]
				.map((marked) => cells.findIndex((c) => asks(c, marked)))
				.find((n) => n !== -1);
			if (at === undefined) return [];
			const notes = cells
				.slice(at + 1)
				.filter((c) => c && !new RegExp(`^${STATUS_WORD}$`, "i").test(c));
			return [entry(cells[at] ?? "", notes.join(", "))];
		}
		const heading = HEADING.exec(line)?.[2];
		if (heading === undefined && !ITEM.test(line)) return [];
		const whole = [heading ?? line.replace(ITEM, "")];
		for (let j = i + 1; heading === undefined && j < content.length; j++) {
			const more = content[j] ?? "";
			if (!more.trim() || ITEM.test(more) || isTableRow(more)) break;
			if (HEADING.test(more) || titleAt(content, j)) break;
			whole.push(more.trim());
		}
		const { question, note } = split(plainText(whole.join(" ")));
		return asks(question, status !== null) ? [entry(question, note)] : [];
	});
}

/** Whether a heading is about this company: its name, or the first word of it. */
function isAbout(heading: string, company: string): boolean {
	const name = slugify(company);
	if (!name || name === "practice") return false;
	const first = slugify(company.split(/\s+/)[0] ?? "");
	return heading.split(", ").some((h) => {
		const at = slugify(h);
		return (
			`-${at}-`.includes(`-${name}-`) || (first.length > 3 && at === first)
		);
	});
}

const isUnder = (q: BankQuestion, company: string) =>
	isAbout(q.heading, company) ||
	q.heading.split(", ").some((h) => same(h, company));

export const bankOf = (questions: readonly BankQuestion[], company: string) =>
	questions.filter((q) => isAbout(q.heading, company));

export interface Finding {
	question: string;
	status: BankStatus;
	note: string;
	/** It was answered again since, so its mark says more than this. */
	outdated?: boolean;
}

function same(a: string, b: string): boolean {
	const words = (t: string) => slugify(t.replace(/['’]/g, ""));
	return words(a) !== "" && words(a) === words(b);
}

const WORD: Record<BankStatus, string> = {
	good: "solid",
	partly: "partial",
	gap: "gap",
};
/** A line with its new mark, or as it was when it is not clear which one. */
function marked(line: string, status: BankStatus): string {
	if (/<!--|-->/.test(line)) return line;
	const marks = line.match(ANY_MARK) ?? [];
	if (marks.length > 1 || statusOf(line) === status) return line;
	if (marks.length === 1) {
		return line.replace(
			// The word beside it has to stay true.
			new RegExp(
				`${marks[0]}(?:(\\s+)(${STATUS_WORD})(?=\\s*(?:$|[|,;.*)—–-])))?`,
				"iu",
			),
			(_, space?: string, word?: string) => {
				if (!word) return MARK[status];
				const next = WORD[status];
				const big = /^[A-Z]/.test(word);
				return `${MARK[status]}${space}${big ? next.replace(/^./, (c) => c.toUpperCase()) : next}`;
			},
		);
	}
	// Someone's own marks, or a table without a column for them.
	if (isTableRow(line) || /\p{Extended_Pictographic}/u.test(line)) return line;
	return line.replace(
		ITEM.test(line) ? ITEM : /^\uFEFF?#+\s+/,
		(m) => `${m}${MARK[status]} `,
	);
}

const FILLER =
	/^(?:(?:(?:so|okay|ok|well|now|alright)\b[,.!]?|(?:great|perfect|right|good|cool|thanks|thank you|yes|yeah)[,.!])\s+)+/i;
const SMALL_TALK =
	/\b(?:hear|see) me\b|\bquestions? (?:for|to) (?:me|us)\b|\bhow are you\b|\b(?:good|right) time\b|\bshall we\b|\bready to (?:start|begin)\b|\bmakes? sense\b/i;

/** The questions in what an interviewer said, without the talk around them. */
function questionsIn(turn: string): string[] {
	const text = turn.replace(/\s+/g, " ").trim();
	// A transcript may come without punctuation.
	const bare =
		!/[.!?]/.test(text) && /^(?:what|why|how|who|which|where)\b/i.test(text);
	return text
		.split(/(?<=[.!?]["”’)]*)\s+/)
		.map((s) => s.replace(FILLER, "").replace(/^./, (c) => c.toUpperCase()))
		.filter((s) => bare || /\?["”’)]*$/.test(s) || REQUEST.test(s));
}

const LONGEST = 300;
/** "Why us?" is a question to keep, "And then?" and "Why not?" are not. */
const worthKeeping = (question: string) =>
	question.length <= LONGEST &&
	!/^(?:and|but|or)\b/i.test(question) &&
	!SMALL_TALK.test(question) &&
	(wordsOf(question).length >= 4 ||
		/^why\s+(?!not\b|so\b|that\b)/i.test(question));

export const isSameQuestion = (known: string, said: string) =>
	[said, ...questionsIn(said)].some((q) => same(known, q));

/** Puts one question under its company, with the line endings of the file. */
function added(bank: string, f: Finding, company: string): string {
	const eol = bank.includes("\r\n") ? "\r\n" : "\n";
	const entry = `- ${MARK[f.status]} ${singleLine(f.question)}${f.note.trim() ? ` — ${singleLine(f.note)}` : ""}`;
	const content = contentLines(bank);
	const titles = content.map((_, i) => titleAt(content, i));
	const from = titles.findIndex(
		(t) => t && (isAbout(t.text, company) || same(t.text, company)),
	);
	if (from === -1) {
		const before = bank.replace(/[\r\n]+$/, "") || "# Question Bank";
		return [before, "", `## ${singleLine(company)}`, "", entry, ""].join(eol);
	}
	const level = titles[from]?.level ?? 0;
	const next = titles.findIndex((t, i) => i > from && t && t.level <= level);
	const lines = bank.split(/\r?\n/);
	const ends = bank.match(/\r?\n/g) ?? [];
	let at = next === -1 ? lines.length : next;
	while (at > from + 1 && !lines[at - 1]?.trim()) at--;
	const more = ITEM.test(content[at - 1] ?? "") ? [entry] : ["", entry];
	lines.splice(at, 0, ...more);
	ends.splice(at - 1, 0, ...more.map(() => eol));
	return lines.map((l, i) => l + (ends[i] ?? "")).join("");
}

/**
 * Marks the questions that were answered, for the company they were answered
 * for. What a real interview asked is added when the bank does not have it.
 */
export function updateQuestionBank(
	text: string,
	findings: readonly Finding[],
	{ company, add }: { company: string | null; add: boolean },
): string {
	return findings.reduce((bank, f) => {
		const known = parseQuestionBank(bank);
		const matches = known.filter((q) => isSameQuestion(q.question, f.question));
		const own = matches.filter((q) => !company || isUnder(q, company));
		// What stands under no heading is for every company.
		const meant = own.length > 0 ? own : matches.filter((q) => !q.heading);
		const [old] = meant;
		if (old) {
			if (meant.length > 1 || f.outdated) return bank;
			let i = -1;
			return bank.replace(/[^\r\n]*(?:\r?\n|$)/g, (line) =>
				++i === old.line ? marked(line, f.status) : line,
			);
		}
		const [question] = questionsIn(f.question)
			.filter(worthKeeping)
			.sort((a, b) => wordsOf(b).length - wordsOf(a).length);
		if (!company || !add || !question) return bank;
		const next = added(bank, { ...f, question }, company);
		// In a file with an open comment or code block it would not be a question.
		return parseQuestionBank(next).length > known.length ? next : bank;
	}, text);
}

/** Whether a later session, with its score, answered the question again. */
export function answeredSince(
	session: Session,
	scored: readonly Session[],
	question: string,
): boolean {
	const general = (s: Session) => slugify(s.company) === "practice";
	return scored.some(
		(s) =>
			s.date > session.date &&
			(general(s) || general(session) || same(s.company, session.company)) &&
			[...s.turns.map((t) => t.question), ...(s.planned ?? [])].some(
				(q) => q !== null && isSameQuestion(question, q),
			),
	);
}

const AS_STATUS = {
	strong: "good",
	solid: "good",
	thin: "partly",
	missed: "gap",
} as const;
/** What a score says about each question of a session. */
export function findingsOf(
	{
		turns,
		planned,
	}: {
		turns: readonly { question: string }[];
		/** What the interviewer was told to ask, turn by turn. */
		planned?: readonly (string | null)[] | undefined;
	},
	answers: readonly {
		status: keyof typeof AS_STATUS | null;
		gap: string | null;
	}[],
	/** Claims the user took back. They are not written down again. */
	claims: readonly string[],
): Finding[] {
	const known = planned?.length === turns.length ? planned : [];
	return turns.flatMap((turn, i) => {
		const question = known[i] ?? turn.question;
		const a = answers[i];
		if (!a?.status) return [];
		const status = AS_STATUS[a.status];
		const gap = status === "good" ? "" : (a.gap ?? "");
		return [
			{
				question,
				status,
				note: claims.some((c) => makesClaim(gap, c)) ? "" : gap,
			},
		];
	});
}
