import { parse, stringify } from "yaml";
import { z } from "zod";
import { slugify } from "./text";

// Format: career-ops' interview-prep/sessions/README.md.

export const ROUNDS = [
	"screen",
	"hiring-manager",
	"technical",
	"system-design",
	"behavioral",
	"onsite",
	"final",
] as const;
export const RoundSchema = z.enum(ROUNDS);
export type Round = z.infer<typeof RoundSchema>;

export const TurnSchema = z.object({
	question: z.string(),
	competencies: z.array(z.string()),
	answer: z.string(),
});
export type Turn = z.infer<typeof TurnSchema>;

// YAML reads a key with nothing after it as null.
const blank = (v: unknown) => v ?? undefined;

const FrontMatterSchema = z.looseObject({
	company: z.string().min(1),
	role: z.preprocess(blank, z.string().default("")),
	round: RoundSchema,
	date: z.iso.date(),
	interviewer_role: z.preprocess(blank, z.string().optional()),
	source: z.enum(["debrief", "practice", "mock", "manual"]).default("manual"),
	/** How many were asked, without follow-ups. Only slothprep writes it. */
	questions: z.number().int().optional().catch(undefined),
	/**
	 * For each turn the question that was planned, which the interviewer then
	 * asked in other words. Only slothprep writes it.
	 */
	planned: z.array(z.string().nullable()).optional().catch(undefined),
});

export const SessionSchema = FrontMatterSchema.extend({
	/** Text in the file that belongs to no question. */
	notes: z.string().default(""),
	turns: z.array(TurnSchema),
});
export type Session = z.output<typeof SessionSchema>;

const normalBreaks = (s: string) => s.replace(/\r\n|[\r\u2028\u2029]/g, "\n");

const MARKER =
	/^(\\*)(##\s|\*\*Interviewer:\*\*|\*\*Candidate:\*\*|<!-- competency:)/;
// A backslash keeps spoken or pasted text that looks like a marker as text.
const escapeMarkers = (s: string) =>
	s
		.split("\n")
		.map((l) => l.replace(MARKER, "\\$1$2"))
		.join("\n");
const unescapeMarkers = (s: string) =>
	s
		.split("\n")
		.map((l) =>
			l.replace(
				/^\\(\\*(?:##\s|\*\*Interviewer:\*\*|\*\*Candidate:\*\*|<!-- competency:))/,
				"$1",
			),
		)
		.join("\n");

const asText = (v: unknown) =>
	typeof v === "string" ? v : stringify(v, { lineWidth: 0 }).trim();

export class SessionFormatError extends Error {
	override name = "SessionFormatError";
}

/**
 * Which lines are inside a code block. One that is not closed before the next
 * question or speaker is not a code block, or it would swallow them.
 */
function codeLines(lines: string[]): boolean[] {
	const inside = lines.map(() => false);
	for (let i = 0; i < lines.length; i++) {
		const fence = /^(`{3,}|~{3,})/.exec(lines[i] ?? "")?.[1];
		if (!fence) continue;
		for (let j = i + 1; j < lines.length; j++) {
			const line = lines[j] ?? "";
			if (/^## Q\d|^\*\*(?:Interviewer|Candidate):\*\*/.test(line)) break;
			if (line.trimEnd() === fence) {
				inside.fill(true, i, j + 1);
				i = j;
				break;
			}
		}
	}
	return inside;
}

export function parseSession(text: string): Session {
	const lines = normalBreaks(text.replace(/^\uFEFF/, "")).split("\n");
	const close = lines.indexOf("---", 1);
	if (lines[0] !== "---" || close === -1) {
		throw new SessionFormatError("The file has no front matter.");
	}
	let raw: unknown;
	try {
		// Warnings would print the offending line, which is the user's text.
		raw = parse(lines.slice(1, close).join("\n"), { logLevel: "error" });
	} catch {
		// The YAML error quotes the file, so it is not passed on.
		throw new SessionFormatError("The front matter is not valid YAML.");
	}
	const front = FrontMatterSchema.safeParse(raw);
	if (!front.success) {
		const keys = front.error.issues.map(
			(i) => i.path.join(".") || "front matter",
		);
		throw new SessionFormatError(
			`Missing or invalid in the front matter: ${[...new Set(keys)].join(", ")}.`,
		);
	}

	const turns: {
		heading: string;
		question: string[];
		competencies: string[];
		answer: string[];
	}[] = [];
	const notes: string[] = [];
	let into = notes;
	const body = lines.slice(close + 1);
	const code = codeLines(body);
	for (const [i, line] of body.entries()) {
		const heading = /^## Q\d+\b[\s:.—–-]*(.*)$/.exec(line);
		if (heading) {
			turns.push({
				heading: (heading[1] ?? "").trim(),
				question: [],
				competencies: [],
				answer: [],
			});
			into = notes;
			if (notes.at(-1)?.trim()) notes.push("");
			continue;
		}
		if (/^##\s/.test(line) && !code[i] && turns.length > 0) {
			// Another section, such as a debrief: not part of the last answer.
			into = notes;
			if (notes.at(-1)?.trim()) notes.push("");
		}
		let turn = turns.at(-1);
		if (!turn) {
			notes.push(line);
			continue;
		}
		const speaker = /^\*\*(Interviewer|Candidate):\*\*[ \t]?(.*)$/.exec(line);
		const tags = /^<!-- competency:\s*(.*?)\s*-->\s*$/.exec(line);
		if (speaker) {
			if (speaker[1] === "Interviewer" && turn.answer.length > 0) {
				// A follow-up under the same heading.
				turn = { heading: "", question: [], competencies: [], answer: [] };
				turns.push(turn);
			}
			into = speaker[1] === "Interviewer" ? turn.question : turn.answer;
			into.push(speaker[2] ?? "");
		} else if (tags) {
			turn.competencies = (tags[1] ?? "")
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);
		} else {
			into.push(line);
		}
	}
	const join = (l: string[]) => unescapeMarkers(l.join("\n").trim());
	for (const t of turns) {
		if (!t.heading) continue;
		if (join(t.question)) notes.push(t.heading);
		else t.question = [t.heading];
	}
	// Keys of ours that a file already uses for something else become notes.
	const { notes: ownNotes, turns: ownTurns, ...fields } = front.data;
	const kept = [
		ownNotes == null ? "" : asText(ownNotes),
		ownTurns == null ? "" : `turns: ${asText(ownTurns)}`,
		join(notes),
	];
	return SessionSchema.parse({
		...fields,
		notes: kept.filter(Boolean).join("\n\n"),
		turns: turns.map((t) => ({
			question: join(t.question),
			competencies: t.competencies,
			answer: join(t.answer),
		})),
	});
}

export function serializeSession(
	session: z.input<typeof SessionSchema>,
): string {
	const {
		turns,
		notes,
		company,
		role,
		round,
		date,
		interviewer_role,
		source,
		...extra
	} = SessionSchema.parse(session);
	const front = stringify(
		{
			company,
			role,
			round,
			date,
			...(interviewer_role ? { interviewer_role } : {}),
			source,
			...extra,
		},
		{ lineWidth: 0 },
	);
	const spoken = (s: string) => escapeMarkers(normalBreaks(s).trim());
	const body = turns.map((t, i) => {
		const tags = t.competencies.map((c) => slugify(c)).filter(Boolean);
		return [
			`## Q${i + 1}`,
			`**Interviewer:** ${spoken(t.question)}`,
			...(tags.length ? [`<!-- competency: ${tags.join(", ")} -->`] : []),
			`**Candidate:** ${spoken(t.answer)}`,
		].join("\n");
	});
	const blocks = notes.trim() ? [spoken(notes), ...body] : body;
	return `---\n${front}---\n\n${blocks.join("\n\n")}\n`;
}

export function sessionFileName(
	s: Pick<Session, "company" | "role" | "round" | "date">,
): string {
	return `${[s.company, s.role].map(slugify).filter(Boolean).join("-") || "practice"}-${s.round}-${s.date}.md`;
}
