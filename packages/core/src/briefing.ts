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
