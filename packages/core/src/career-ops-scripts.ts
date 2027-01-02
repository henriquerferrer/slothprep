import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { parseQuestionBank, plainText } from "./question-bank";

// Runs scripts of the user's own career-ops. They only read. Without one, or
// when its answer has another form, the page does without it: every function
// here then returns null.

type Script =
	"story-provenance-check.mjs" | "match-star.mjs" | "weekly-digest.mjs";
interface Options {
	timeoutMs?: number;
}

function run(
	root: string,
	script: Script,
	args: string[] = [],
	{ timeoutMs = 10_000 }: Options = {},
): Promise<string | null> {
	const file = join(root, script);
	if (!existsSync(file)) return Promise.resolve(null);
	const { PATH, HOME } = process.env;
	return new Promise((done) => {
		execFile(
			process.execPath,
			[file, ...args],
			{
				cwd: root,
				// Nothing else of this process is its business.
				env: { PATH, HOME, CAREER_OPS_ROOT: root },
				timeout: timeoutMs,
				killSignal: "SIGKILL",
				maxBuffer: 5_000_000,
			},
			// What it prints on failing can quote the user's files.
			(error, stdout) => done(error ? null : stdout),
		);
	});
}

function parsed<T>(schema: z.ZodType<T>, text: string | null): T | null {
	if (text === null) return null;
	try {
		return schema.parse(JSON.parse(text));
	} catch {
		return null;
	}
}

const ClaimsSchema = z.array(
	z.object({ story: z.string(), claim: z.string() }),
);
const FiguresSchema = z.object({
	existing: ClaimsSchema,
	supportedByResume: ClaimsSchema,
	derivedUnverified: ClaimsSchema,
	userCannotConfirm: ClaimsSchema,
});
const STATES = {
	/** In the CV, or confirmed by the user. */
	existing: "backed",
	/** The CV tells of it, without this figure. */
	supportedByResume: "partly",
	derivedUnverified: "unverified",
	userCannotConfirm: "unconfirmable",
} as const;
export interface StoryFigure {
	claim: string;
	state: (typeof STATES)[keyof typeof STATES];
}

/** The figures of one story, and whether the CV has them. */
export async function storyFigures(
	root: string,
	title: string,
	opts?: Options,
): Promise<StoryFigure[] | null> {
	const found = parsed(
		FiguresSchema,
		await run(root, "story-provenance-check.mjs", [], opts),
	);
	return (
		found &&
		(Object.keys(STATES) as (keyof typeof STATES)[]).flatMap((k) =>
			found[k]
				.filter((c) => c.story === title)
				.map(({ claim }) => ({ claim, state: STATES[k] })),
		)
	);
}

/** Title of the story that fits a question best. Null when none does. */
export async function bestStory(
	root: string,
	question: string,
	opts?: Options,
): Promise<string | null> {
	// A question must not be taken for an option.
	const text = question
		.replaceAll("\0", "")
		.replace(/(^|\s)-+(?=\S)/g, "$1")
		.slice(0, 1000);
	if (!text.trim()) return null;
	const out = await run(root, "match-star.mjs", [text], opts);
	const score = Number(
		/^Match 1 of \d+ \(score: (\d+)\)/m.exec(out ?? "")?.[1],
	);
	if (!(score > 0)) return null;
	return /^— (.+?)(?: \[[^\]]*\])?$/m.exec(out ?? "")?.[1] ?? null;
}

const DigestSchema = z.object({
	metadata: z.object({
		range: z.object({ from: z.string(), to: z.string() }),
		sessionsInRange: z.number(),
	}),
	recurringCompetencies: z.array(
		z.object({ tag: z.string(), count: z.number() }),
	),
	recurringGaps: z.array(
		z.object({ company: z.string(), gaps: z.array(z.string()) }),
	),
});

/** What came up in the sessions of this week. */
export async function weekDigest(root: string, opts?: Options) {
	const d = parsed(
		DigestSchema,
		await run(root, "weekly-digest.mjs", [], opts),
	);
	return (
		d && {
			...d.metadata.range,
			sessions: d.metadata.sessionsInRange,
			recurring: d.recurringCompetencies,
			gaps: d.recurringGaps.map(({ company, gaps }) => ({
				company,
				questions: [
					...new Set(
						gaps
							.map((g) => g.replace(/^\s*[-*+]\s+/, ""))
							.map(
								(g) => parseQuestionBank(`- ${g}`)[0]?.question ?? plainText(g),
							)
							.filter(Boolean),
					),
				],
			})),
		}
	);
}
