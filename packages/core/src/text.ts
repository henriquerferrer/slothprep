// Small helpers shared by the career-ops file readers.

export function slugify(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "");
}

/** One line of text that can neither open nor close an HTML comment. */
export function singleLine(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.trim()
		.replaceAll("<!--", "<! --")
		.replaceAll("-->", "-- >");
}

export function splitLines(text: string): string[] {
	return text.split(/\r?\n/);
}

const OPEN_FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CLOSE_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * The file's lines with HTML comments and fenced code blanked out, so an
 * example inside one is never read as content. Line numbers are unchanged.
 */
export function contentLines(text: string): string[] {
	const fenced = fencedLines(text);
	return splitLines(withoutComments(text)).map((line, i) =>
		fenced[i] ? "" : line,
	);
}

/** The file's lines as a reader should see them: comments out, code untouched. */
export function shownLines(text: string): string[] {
	const fenced = fencedLines(text);
	const original = splitLines(text);
	return splitLines(withoutComments(text)).map((line, i) =>
		fenced[i] ? (original[i] ?? "") : line,
	);
}

const withoutComments = (text: string) =>
	text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ""));

function fencedLines(text: string): boolean[] {
	let fence: string | null = null;
	return splitLines(withoutComments(text)).map((line) => {
		if (fence) {
			const close = CLOSE_FENCE.exec(line)?.[1];
			if (close && close[0] === fence[0] && close.length >= fence.length) {
				fence = null;
			}
			return true;
		}
		const open = OPEN_FENCE.exec(line);
		if (open?.[1] && !(open[1][0] === "`" && open[2]?.includes("`"))) {
			fence = open[1];
			return true;
		}
		return false;
	});
}

// The closing pipe is optional, as in Markdown.
const TABLE_ROW = /^\s*\|.*\|/;
export const isTableRow = (line: string) => TABLE_ROW.test(line);

export function tableCells(line: string): string[] {
	return line
		.trim()
		.replace(/^\|/, "")
		.replace(/(?<!\\)\|$/, "")
		.split(/(?<!\\)\|/)
		.map((c) => c.trim().replaceAll("\\|", "|"));
}

const isSeparator = (cells: string[]) => cells.every((c) => /^:?-+:?$/.test(c));

/** Rows of the first table in `lines`, keyed by lower-cased column name. */
export function firstTable(lines: string[]): Record<string, string>[] {
	const start = lines.findIndex(isTableRow);
	if (start === -1) return [];
	const block: string[] = [];
	for (const line of lines.slice(start)) {
		if (!isTableRow(line)) break;
		block.push(line);
	}
	const header = tableCells(block[0] ?? "").map((c) => c.toLowerCase());
	return block
		.slice(1)
		.map(tableCells)
		.filter((cells) => !isSeparator(cells))
		.map((cells) => {
			// A stray pipe makes one cell too many: it belongs to the last column.
			const last = cells.slice(header.length - 1).join(" | ");
			return Object.fromEntries(
				header.map((name, i) => [
					name,
					(i === header.length - 1 ? last : cells[i]) ?? "",
				]),
			);
		});
}

/** `**Label:** value` lines, first one wins, keyed by label. */
export function boldFields(lines: string[]): Record<string, string> {
	const out: Record<string, string> = {};
	for (const line of lines) {
		const m = /^\s*(?:[-*+]\s+)?\*\*([^*]+?):\*\*[ \t]*(.*)$/.exec(line);
		if (m?.[1] && !(m[1] in out)) out[m[1]] = (m[2] ?? "").trim();
	}
	return out;
}

export interface Section {
	title: string;
	body: string;
}

interface Part {
	title: string;
	/** Content lines, for reading fields. */
	lines: string[];
	/** The same lines as written, for showing. */
	raw: string[];
}

/**
 * Split on headings of exactly `level`, keeping text before the first. `source`
 * is the unfiltered text the content lines came from.
 */
export function splitSections(
	lines: string[],
	level: number,
	source: string[] = lines,
): { intro: string[]; rawIntro: string[]; sections: Part[] } {
	const re = new RegExp(`^#{${level}}\\s+(.*)$`);
	const intro: string[] = [];
	const rawIntro: string[] = [];
	const sections: Part[] = [];
	lines.forEach((line, i) => {
		const m = re.exec(line);
		if (m) {
			sections.push({ title: (m[1] ?? "").trim(), lines: [], raw: [] });
			return;
		}
		const part = sections.at(-1);
		(part?.lines ?? intro).push(line);
		(part?.raw ?? rawIntro).push(source[i] ?? "");
	});
	return { intro, rawIntro, sections };
}

/** What stands above the first section, without the title, as a section. */
export function introSection(intro: string[], rawIntro: string[]): Section[] {
	const body = rawIntro
		.filter((_, i) => !/^#\s/.test(intro[i] ?? ""))
		.join("\n")
		.trim();
	return body ? [{ title: "Before the first heading", body }] : [];
}

/** "Interview Intel: Acme — Engineer" to its two halves. */
export function splitCompanyRole(title: string): {
	company: string;
	role: string;
} {
	const rest = title.replace(/^[^:—]*:\s*/, "");
	const [company = "", ...role] = rest.split(/\s+[—–]\s+/);
	return { company: company.trim(), role: role.join(" — ").trim() };
}
