import type { Round } from "./sessions";
import { contentLines, singleLine } from "./text";
import type { Workspace } from "./workspace";

export const NAMES_FILE = "interview-prep/confidential-names.md";

const cut = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max)}\n[cut]` : text;

const part = (title: string, text: string | null, max: number) =>
	text?.trim() ? `## ${title}\n\n${cut(text.trim(), max)}` : null;

/**
 * What an interviewer would have read: the role, the process and the CV. The
 * story bank stays out, because a real interviewer has not seen it.
 */
export function interviewerBriefing(ws: Workspace, slug: string | null) {
	const entry = slug ? ws.companies().find((c) => c.slug === slug) : undefined;
	const prep = entry?.prep ? ws.read(`interview-prep/${entry.slug}.md`) : null;
	return [
		part("The role and the process", prep, 20_000),
		part(
			"What the posting asks for",
			entry?.report?.plan.map((p) => `- ${p.requirement}`).join("\n") ?? null,
			4_000,
		),
		part("The candidate's CV", ws.read("cv.md"), 12_000),
	]
		.filter((p) => p !== null)
		.join("\n\n");
}

/**
 * Text to paste into a voice app of another company. Short, and without what
 * should stay here: contact details, links and names the user keeps to
 * themselves.
 */
export function voiceBriefing(
	ws: Workspace,
	opts: {
		slug: string | null;
		round: Round;
		questions: number;
		minutes: number;
	},
	names: readonly string[],
): string {
	const entry = opts.slug
		? ws.companies().find((c) => c.slug === opts.slug)
		: undefined;
	const prep = entry?.prep ? ws.read(`interview-prep/${entry.slug}.md`) : null;
	const secret = names.map((n) => n.toLowerCase());
	const clean = (text: string | null) =>
		text
			?.split("\n")
			.filter((line) => {
				const l = line.toLowerCase();
				return (
					!/\S@\S+\.\S|https?:|www\.|\+?\d[\d ()/-]{7,}\d/.test(l) &&
					!secret.some((n) => l.includes(n))
				);
			})
			.join("\n") ?? null;
	const where = [entry?.role, entry?.company].filter(Boolean).join(" at ");
	return [
		`Play the interviewer in a practice job interview with me${where && ` for ${where}`}. It is a ${opts.round.replace("-", " ")} interview with ${opts.questions} questions in about ${opts.minutes} minutes.`,
		"Stay in character. Ask one question at a time and wait until I am done. Follow up on what I actually said, at most twice per question. Give no feedback, praise or hints until the end, then only say that the interview is over.",
		"When I ask for the transcript, write it word for word, each turn on a new line that starts with Interviewer: or Candidate:",
		part("The role and the process", clean(prep), 3_500),
		part(
			"What the posting asks for",
			clean(
				entry?.report?.plan.map((p) => `- ${p.requirement}`).join("\n") ?? null,
			),
			1_200,
		),
		part("My CV", clean(ws.read("cv.md")), 2_800),
	]
		.filter((p) => p !== null)
		.join("\n\n");
}

/** One name per list item. Anything else in the file is ignored. */
export function parseNames(text: string): string[] {
	const names = contentLines(text).flatMap(
		(l) => /^\s*[-*+]\s+(.+)$/.exec(l)?.[1]?.trim() ?? [],
	);
	return [...new Set(names)].filter(Boolean);
}

export function serializeNames(names: readonly string[]): string {
	const list = [...new Set(names.map((n) => singleLine(n).trim()))].filter(
		Boolean,
	);
	return `# Names you must not say\n\nslothprep warns when one of these comes up in an answer.\n\n${list.map((n) => `- ${n}\n`).join("")}`;
}
