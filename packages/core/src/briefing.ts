import { mentions } from "./names";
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

const CONTACT = [
	/(?:mailto:)?[\w.+-]+\s*(?:@|[[(]\s*at\s*[\])])\s*[\w-]+(?:\s*(?:\.|[[(]\s*dot\s*[\])])\s*[\w-]+)*/gi,
	/(?:https?:\/\/|www\.)\S+/gi,
	// An address without https: with a path, or with a common ending.
	/(?<![\w@])(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi,
	/(?<![\w@])(?:[a-z0-9-]+\.)+(?:com|org|dev|me|app|co|pt|de|uk|eu|es|fr)\b/gi,
	/\+\d[\d\s().-]{6,}\d/g,
	/(?<![\w-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w-])/g,
	/(?<![\w-])0\d{2,4}[ /-]?\d{5,8}(?![\w-])/g,
];
/** Groups of digits as phone numbers are written, in most countries. */
const DIGITS =
	/(?<![\w.,-])\(?\d{2,5}\)?(?:[ .-]{1,2}\d{2,5}){1,5}(?![\w-]|[.,]\d)/g;
const withoutPhone = (found: string) => {
	const groups = found.match(/\d+/g) ?? [];
	const digits = groups.join("").length;
	const size = groups.slice(1).every((g) => g === "000");
	const years = groups.every((g) => /^(?:19|20)\d\d$/.test(g));
	return digits < 9 || digits > 15 || size || years ? found : "";
};
const withoutContact = (line: string) =>
	CONTACT.reduce(
		(l, c) => l.replace(c, ""),
		line.replace(/\u00a0/g, " "),
	).replace(DIGITS, withoutPhone);

const HEADING = /^(#{1,6})\s+(.+?)[\s#]*$/;
const BOLD_LINE = /^\s*(?:\*\*|__)([^*_]+?):?(?:\*\*|__):?\s*$/;
const ABOUT_CONTACT =
	/^(?:contacts?|address|(?:contact|personal) (?:details|info|information|data)|how to reach me|reach me|links)\W*$/i;

/** Without the sections that say how to reach the owner of a CV. */
function withoutContactSection(cv: string): string {
	let skipped = 0;
	return cv
		.split("\n")
		.filter((line) => {
			const heading = HEADING.exec(line);
			const title = heading?.[2] ?? BOLD_LINE.exec(line)?.[1];
			if (!title) return skipped === 0;
			// A bold line ranks below every heading.
			const rank = heading?.[1]?.length ?? 7;
			if (skipped === 0 || rank <= skipped) {
				skipped = ABOUT_CONTACT.test(title.replace(/[*_]/g, "")) ? rank : 0;
			}
			return skipped === 0;
		})
		.join("\n");
}

/** The lines above the first section of a CV are how to reach its owner. */
function withoutHeader(cv: string): string {
	const lines = cv.split("\n");
	const first = lines.findIndex((l) => /^##\s/.test(l));
	return lines
		.filter(
			(l, i) => i >= first || !(/\d|[|·•]/.test(l) || withoutContact(l) !== l),
		)
		.join("\n");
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
	const listed = (text: string) => names.some((n) => mentions(text, n));
	// Its own files call a company by the first word of its name.
	const short = entry?.company.split(/\s+/)[0] ?? "";
	const hidden = entry && short.length > 3 && listed(entry.company);
	const secret = (text: string) =>
		listed(text) || Boolean(hidden && mentions(text, short));
	const clean = (text: string | null) => {
		if (!text) return null;
		const lines = text.split("\n");
		return lines
			.filter((line, i) => {
				// A name can be split by the end of a line.
				const next = lines[i + 1] ?? "";
				const last = lines[i - 1] ?? "";
				const split = (a: string, b: string) =>
					secret(`${a} ${b.trim()}`) && !secret(a) && !secret(b);
				return !secret(line) && !split(line, next) && !split(last, line);
			})
			.map(withoutContact)
			.join("\n");
	};
	const cv = ws.read("cv.md");
	const where = [entry?.role, entry?.company]
		.filter((w) => w && !secret(w))
		.join(" at ");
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
		part("My CV", clean(cv && withoutHeader(withoutContactSection(cv))), 2_800),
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
