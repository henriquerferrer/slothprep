// What an assistant proposes, as changes that can be looked at and applied one
// by one. Apart from ai-drill.ts because the browser needs it too.

export interface Edit {
	/** Null when it names no file of the drill. */
	file: string | null;
	/** The lines to replace. Empty to add at the end. */
	search: string;
	replace: string;
}
export type Piece =
	| { kind: "text"; text: string }
	| ({ kind: "edit" } & Edit)
	/** It is still being written. */
	| { kind: "coming"; file: string | null };

const FENCE = /^\s*(?:`{3,}|~{3,})/;
const SEARCH = /^(\s*)<{5,}\s*SEARCH\s*$/;
const MIDDLE = /^={5,}\s*$/;
const REPLACE = /^>{5,}(?:\s*REPLACE)?\s*$/;
const FILE_NAME = /^[\w./-]+\.\w+$/;

/** Takes a reply apart into text and changes, in order. */
export function parseAssistant(
	reply: string,
	files: readonly string[],
): Piece[] {
	const lines = reply.replace(/\r\n?/g, "\n").split("\n");
	const out: Piece[] = [];
	let text: string[] = [];
	const flush = () => {
		const said = text.join("\n").trim();
		if (said) out.push({ kind: "text", text: said });
		text = [];
	};
	/** Takes the last line off the text when it is one of these. */
	const takeLast = (is: (line: string) => boolean): string | null => {
		while (text.length > 0 && !text.at(-1)?.trim()) text.pop();
		const last = text.at(-1);
		if (last === undefined || !is(last)) return null;
		text.pop();
		return last;
	};
	/** A code block opened for a change, and maybe for more than one. */
	let inBlock = false;
	// A fence that is not closed yet was opened for this change.
	const openFence = () =>
		text.filter((l) => FENCE.test(l)).length % 2 === 1
			? takeLast((l) => FENCE.test(l))
			: null;
	const bare = (line: string) =>
		line
			.replace(/[*`#:]/g, "")
			.trim()
			.replace(/^\.\//, "");
	/** Of the change before. Undefined when there was none. */
	let file: string | null | undefined;
	/** The one file that a sentence names. */
	const fileIn = (sentence: string | null | undefined) => {
		const words = (sentence ?? "")
			.split(/[\s*`:;,()"']+/)
			.map((w) => w.replace(/[.!?]+$/, ""));
		const meant = files.filter((f) => words.includes(f));
		return meant.length === 1 ? meant[0] : undefined;
	};
	/** The file that the line above is about: by itself, or in a sentence. */
	const fileAbove = (): string | null | undefined => {
		const named = takeLast((l) => FILE_NAME.test(bare(l)));
		return named === null
			? fileIn(text.at(-1))
			: (files.find((f) => f === bare(named)) ?? null);
	};

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? "";
		const start = SEARCH.exec(line);
		if (!start) {
			if (inBlock && FENCE.test(line)) inBlock = false;
			else text.push(line);
			continue;
		}
		const inner = openFence();
		const named = fileAbove();
		const outer = openFence();
		inBlock ||= inner !== null || outer !== null;
		const above = fileIn(inner) ?? named;
		if (above !== undefined) file = above;
		else if (file === undefined) {
			file = files.length === 1 ? (files[0] ?? null) : null;
		}
		flush();
		// In a list, all of it is as far in as its first line.
		const indent = start[1] ?? "";
		const inward = (l: string) =>
			l.startsWith(indent) ? l.slice(indent.length) : l;
		const middle = lines.findIndex((l, j) => j > i && MIDDLE.test(inward(l)));
		const end =
			middle === -1
				? -1
				: lines.findIndex((l, j) => j > middle && REPLACE.test(inward(l)));
		if (end === -1) {
			out.push({ kind: "coming", file });
			return out;
		}
		out.push({
			kind: "edit",
			file,
			search: lines
				.slice(i + 1, middle)
				.map(inward)
				.join("\n"),
			replace: lines
				.slice(middle + 1, end)
				.map(inward)
				.join("\n"),
		});
		i = end;
	}
	flush();
	return out;
}

/** The changes of a reply, in order. Their place is their number. */
export const editsOf = (reply: string, files: readonly string[]): Edit[] =>
	parseAssistant(reply, files).flatMap((p) =>
		p.kind === "edit"
			? [{ file: p.file, search: p.search, replace: p.replace }]
			: [],
	);

/** The text with the change, or null where it is not clear what is meant. */
export function applyEdit(
	text: string,
	{ search, replace }: Pick<Edit, "search" | "replace">,
): string | null {
	if (!search.trim()) {
		return text.trim() ? `${text.trimEnd()}\n\n\n${replace}\n` : `${replace}\n`;
	}
	const have = text.split("\n");
	const want = search.split("\n").map((l) => l.trimEnd());
	const places = have.flatMap((_, i) =>
		want.every((l, j) => have[i + j]?.trimEnd() === l) ? [i] : [],
	);
	const [at] = places;
	if (at === undefined || places.length > 1) return null;
	return [
		...have.slice(0, at),
		...(replace === "" ? [] : replace.split("\n")),
		...have.slice(at + want.length),
	].join("\n");
}

const hasLines = (text: string, part: string) => {
	const have = text.split("\n").map((l) => l.trimEnd());
	const want = part.split("\n").map((l) => l.trimEnd());
	return have.some((_, i) => want.every((l, j) => have[i + j] === l));
};

/** Whether an applied change is still there, also when a part was edited. */
export function isIn(
	text: string,
	change: Pick<Edit, "search" | "replace">,
): boolean {
	const { search, replace } = change;
	if (applyEdit(text, change) === null) return true;
	// What only adds fits again, so look for what it added.
	if (search.trim() && !hasLines(replace, search)) return false;
	if (hasLines(text, replace)) return true;
	const added = changedLines(search, replace).flatMap((l) =>
		l.sign === "+" && l.text.trim() ? [l.text.trim()] : [],
	);
	const have = new Set(text.split("\n").map((l) => l.trim()));
	return added.filter((l) => have.has(l)).length * 2 >= added.length;
}

export interface ChangedLine {
	sign: " " | "-" | "+";
	text: string;
}

/** Line by line, what goes and what comes. */
export function changedLines(before: string, after: string): ChangedLine[] {
	const a = before === "" ? [] : before.split("\n");
	const b = after === "" ? [] : after.split("\n");
	// The longest run of lines both have, counted from the end.
	const same = Array.from({ length: a.length + 1 }, () =>
		new Array<number>(b.length + 1).fill(0),
	);
	const at = (i: number, j: number) => same[i]?.[j] ?? 0;
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			const row = same[i];
			if (row) {
				row[j] =
					a[i] === b[j]
						? at(i + 1, j + 1) + 1
						: Math.max(at(i + 1, j), at(i, j + 1));
			}
		}
	}
	const out: ChangedLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length || j < b.length) {
		const was = a[i];
		const is = b[j];
		if (was !== undefined && was === is) {
			out.push({ sign: " ", text: was });
			i++;
			j++;
		} else if (was !== undefined && at(i + 1, j) >= at(i, j + 1)) {
			out.push({ sign: "-", text: was });
			i++;
		} else {
			out.push({ sign: "+", text: is ?? "" });
			j++;
		}
	}
	return out;
}
