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

const FrontMatterSchema = z.looseObject({
	company: z.string().min(1),
	role: z.string().default(""),
	round: RoundSchema,
	date: z.iso.date(),
	interviewer_role: z.string().optional(),
	source: z.enum(["debrief", "practice", "mock", "manual"]).default("manual"),
});

export const SessionSchema = FrontMatterSchema.extend({
	turns: z.array(TurnSchema),
});
export type Session = z.infer<typeof SessionSchema>;

const MARKER =
	/^(\\*)(## Q\d|\*\*Interviewer:\*\*|\*\*Candidate:\*\*|<!-- competency:)/;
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
				/^\\(\\*(?:## Q\d|\*\*Interviewer:\*\*|\*\*Candidate:\*\*|<!-- competency:))/,
				"$1",
			),
		)
		.join("\n");

export class SessionFormatError extends Error {
	override name = "SessionFormatError";
}

export function parseSession(text: string): Session {
	const lines = text.replaceAll("\r\n", "\n").split("\n");
	const close = lines.indexOf("---", 1);
	if (lines[0] !== "---" || close === -1) {
		throw new SessionFormatError("The file has no front matter.");
	}
	let raw: unknown;
	try {
		raw = parse(lines.slice(1, close).join("\n"));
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
		question: string[];
		competencies: string[];
		answer: string[];
	}[] = [];
	let into: string[] | null = null;
	for (const line of lines.slice(close + 1)) {
		if (/^## Q\d+\s*$/.test(line)) {
			turns.push({ question: [], competencies: [], answer: [] });
			into = null;
			continue;
		}
		const turn = turns.at(-1);
		if (!turn) continue;
		const speaker = /^\*\*(Interviewer|Candidate):\*\*[ \t]?(.*)$/.exec(line);
		const tags = /^<!-- competency:\s*(.*?)\s*-->\s*$/.exec(line);
		if (speaker) {
			into = speaker[1] === "Interviewer" ? turn.question : turn.answer;
			into.push(speaker[2] ?? "");
		} else if (tags) {
			turn.competencies = (tags[1] ?? "")
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);
		} else {
			into?.push(line);
		}
	}
	const join = (l: string[]) => unescapeMarkers(l.join("\n").trim());
	return SessionSchema.parse({
		...front.data,
		turns: turns.map((t) => ({
			question: join(t.question),
			competencies: t.competencies,
			answer: join(t.answer),
		})),
	});
}

export function serializeSession(session: Session): string {
	const {
		turns,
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
	const body = turns.map((t, i) => {
		const tags = t.competencies.map((c) => slugify(c)).filter(Boolean);
		return [
			`## Q${i + 1}`,
			`**Interviewer:** ${escapeMarkers(t.question.trim())}`,
			...(tags.length ? [`<!-- competency: ${tags.join(", ")} -->`] : []),
			`**Candidate:** ${escapeMarkers(t.answer.trim())}`,
		].join("\n");
	});
	return `---\n${front}---\n\n${body.join("\n\n")}\n`;
}

export function sessionFileName(
	s: Pick<Session, "company" | "role" | "round" | "date">,
): string {
	return `${[s.company, s.role].map(slugify).filter(Boolean).join("-") || "practice"}-${s.round}-${s.date}.md`;
}
