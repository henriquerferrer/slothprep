import { contentLines, splitLines } from "./text";

// Slides written in Markdown, the way Marp, Slidev and reveal.js read them: a
// line of three dashes starts the next one. No node here; the browser uses it.

export interface Slide {
	title: string;
	/** Markdown, without the heading and the notes. */
	body: string;
	notes: string;
}
export interface Deck {
	title: string;
	slides: Slide[];
}

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const RULE = /^-{3,}\s*$/;
/** Marp's settings. Any other comment is something to say. */
const DIRECTIVE =
	/^\s*_?(?:marp|theme|style|class|color|size|math|lang|title|author|description|keywords|url|image|header|footer|paginate|headingDivider|transition|background(?:Color|Image|Position|Repeat|Size)?)\s*:/;
const isDirective = (comment: string) =>
	comment
		.split("\n")
		.filter((l) => l.trim())
		.every((l) => DIRECTIVE.test(l));

const MAX_TITLE = 200;
export const MAX_SLIDES = 300;
export const MAX_SLIDE_TEXT = 50_000;

function withoutFrontMatter(lines: string[]): string[] {
	const first = lines.findIndex((l) => l.trim() !== "");
	if (first === -1 || !RULE.test(lines[first] ?? "")) return lines;
	const end = lines.findIndex((l, i) => i > first && RULE.test(l));
	const inside = lines.slice(first + 1, end);
	// Slidev's own template puts a remark above its first setting.
	const filled = inside.findIndex((l) => l.trim());
	const key = inside.findIndex((l, i) => i >= filled && !l.startsWith("#"));
	// Only settings. A deck can also begin with an empty slide.
	const isSettings =
		end !== -1 &&
		inside.length > 0 &&
		inside.every((l) => /^(?:\s*$|\s+\S|#|-\s|[\w-]+\s*:)/.test(l)) &&
		/^[\w-]+\s*:/.test(inside[key] ?? "");
	return isSettings ? lines.slice(end + 1) : lines.slice(first + 1);
}

/** Slidev's settings of one slide, right between two lines of dashes. */
function isSlideSettings(part: readonly string[]): boolean {
	return (
		/^[a-z][\w-]*:(?:\s|$)/.test(part[0] ?? "") &&
		part.every((l) => /^(?:[a-z][\w-]*:(?:\s|$)|\s+\S|-\s)/.test(l))
	);
}

/** Headings underlined with signs, written with number signs instead. */
function withPlainHeadings(lines: string[]): string[] {
	const content = contentLines(lines.join("\n"));
	const out = [...lines];
	content.forEach((line, i) => {
		const text = content[i - 1]?.trim() ?? "";
		// Three dashes below a line divide slides here; an underline is longer.
		const level = /^={3,}\s*$/.test(line)
			? "#"
			: /^-{4,}\s*$/.test(line) && "##";
		if (!level || !text || content[i - 2]?.trim()) return;
		if (/^(?:#|[-*+>|]|\d+[.)]\s)/.test(text)) return;
		out[i - 1] = `${level} ${text}`;
		out[i] = "";
	});
	return out;
}

/** An embedded picture is a hundred thousand signs that nobody reads. */
export const withoutPictureData = (text: string) =>
	text
		.replace(/!\[[^\]]*\]\(\s*<?data:[^)]*\)/g, "")
		.replace(/^\s*\[[^\]]+\]:\s*<?data:\S*.*$/gm, "")
		.replace(
			/<img\b(?:"[^"]*"|'[^']*'|[^>"'])*?\ssrc\s*=\s*(?:"data:[^"]*"|'data:[^']*'|data:[^\s>]*)(?:"[^"]*"|'[^']*'|[^>"'])*>/gi,
			"",
		)
		.replace(/url\(\s*(["']?)data:[^)]*\)/gi, "none");

/** Cuts before (or at) the lines where a slide starts, never inside code. */
function cut(
	lines: string[],
	starts: (line: string) => boolean,
	drop: boolean,
) {
	const content = contentLines(lines.join("\n"));
	const parts: string[][] = [[]];
	lines.forEach((line, i) => {
		if (starts(content[i] ?? "")) parts.push(drop ? [] : [line]);
		else parts.at(-1)?.push(line);
	});
	return parts;
}

function slideOf(lines: string[]): Slide | null {
	const notes: string[] = [];
	const text = lines
		.join("\n")
		.replace(/<!--([\s\S]*?)-->/g, (_, comment: string) => {
			if (!isDirective(comment)) notes.push(comment.trim());
			return "";
		});
	const content = contentLines(text);
	let shown = splitLines(text);
	const note = content.findIndex((l) => /^notes?:/i.test(l));
	if (note !== -1) {
		notes.push(
			shown
				.slice(note)
				.join("\n")
				.replace(/^notes?:\s*/i, "")
				.trim(),
		);
		shown = shown.slice(0, note);
	}
	const at = content.findIndex((l, i) => i < shown.length && HEADING.test(l));
	const heading = HEADING.exec(content[at] ?? "")?.[1];
	if (heading) shown.splice(at, 1);
	const body = shown.join("\n").trim();
	if (!heading && !body) return null;
	const title = heading ?? plainLines(body)[0] ?? "Without a heading";
	return {
		title: shortened(plain(title)),
		body,
		notes: notes.filter(Boolean).join("\n\n"),
	};
}

const shortened = (title: string) =>
	title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;

/** Headings of the first two levels, or of the largest one that repeats. */
function headingThatDivides(lines: string[]): RegExp {
	const levels = contentLines(lines.join("\n")).flatMap(
		(l) => /^(#{1,6})\s/.exec(l)?.[1]?.length ?? [],
	);
	const count = (level: number) => levels.filter((l) => l === level).length;
	const deepest =
		levels.filter((l) => l <= 2).length > 1
			? 2
			: ([3, 4, 5, 6].find((l) => count(l) > 1) ?? 2);
	return new RegExp(`^#{1,${deepest}}\\s`);
}

export function parseDeck(text: string): Deck {
	const lines = withPlainHeadings(
		withoutFrontMatter(
			splitLines(withoutPictureData(text.replace(/^\uFEFF/, ""))),
		),
	);
	let parts = cut(lines, (l) => RULE.test(l), true).filter(
		(p, i) => i === 0 || !isSlideSettings(p),
	);
	if (parts.length === 1) {
		const divides = headingThatDivides(lines);
		parts = cut(lines, (l) => divides.test(l), false);
	}
	const slides = parts.flatMap((p) => slideOf(p) ?? []);
	return { title: slides[0]?.title ?? "", slides };
}

/** Why a deck cannot be presented, or null. */
export function deckProblem({ slides }: Deck): string | null {
	if (slides.length === 0) {
		return "There are no slides in this text. Put a line with three dashes between slides.";
	}
	if (slides.length > MAX_SLIDES) {
		return `These are ${slides.length} slides, and ${MAX_SLIDES} are the most slothprep takes. Check where the slides are divided.`;
	}
	const long = slides.findIndex(
		(s) => Math.max(s.body.length, s.notes.length) > MAX_SLIDE_TEXT,
	);
	return long === -1
		? null
		: `Slide ${long + 1} has more than ${MAX_SLIDE_TEXT} characters. Check where the slides are divided.`;
}

/** Between the cells of a table. */
export const CELLS = " | ";

const plain = (line: string) =>
	line
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/<[^>]+>/g, "")
		.replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, "")
		.replace(/^\s*>\s?/, "")
		.replace(/^#{1,6}\s+/, "")
		.replace(/\*\*|__|`|~~/g, "")
		.replace(/(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, "")
		.replace(/^\s*\||\|\s*$/g, "")
		.replace(/\s*\|\s*/g, CELLS)
		.trim();

const plainLines = (body: string) =>
	contentLines(body)
		.filter((l) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l))
		.map(plain)
		.filter(Boolean);

/** Line by line, with the cells of a table still apart. */
export const shownLines = (slide: Slide): string[] => plainLines(slide.body);

/** What the audience reads below the heading. Code and pictures are not read. */
export const shownText = (slide: Slide): string =>
	// Two numbers in two cells are not one large number.
	shownLines(slide).join("\n").replaceAll(CELLS, ", ");
