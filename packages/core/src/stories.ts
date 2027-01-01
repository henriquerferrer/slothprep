import { z } from "zod";
import { COMPETENCIES, type CompetencyId, competencyOf } from "./competencies";
import {
	contentLines,
	isTableRow,
	singleLine,
	slugify,
	tableCells,
} from "./text";

// career-ops reads a story as a `### ` block of single-line `**Label:** value`
// fields that ends at a table row or a `#`/`##` heading, and needs an Action
// line (see its templates/story-bank.template.md). The same rules apply here so
// both tools see the same stories. The last four fields are slothprep's own;
// career-ops ignores labels it does not know.

export const StorySchema = z.object({
	id: z.string().min(1),
	line: z.number().int().positive(),
	theme: z.string(),
	title: z.string(),
	source: z.string(),
	situation: z.string(),
	task: z.string(),
	action: z.string().min(1),
	result: z.string(),
	reflection: z.string(),
	provenance: z.string(),
	tags: z.array(z.string()),
	anchors: z.array(z.string()),
	firstLine: z.string(),
	lastLine: z.string(),
	doNotClaim: z.array(z.string()),
});
export type Story = z.infer<typeof StorySchema>;

export const StoryPatchSchema = z
	.object({
		situation: z.string().max(4000),
		task: z.string().max(4000),
		action: z.string().max(4000),
		result: z.string().max(4000),
		reflection: z.string().max(4000),
		tags: z.array(z.string().max(80)).max(20),
		anchors: z.array(z.string().max(200)).max(10),
		firstLine: z.string().max(500),
		lastLine: z.string().max(500),
		doNotClaim: z.array(z.string().max(300)).max(20),
	})
	.partial();
/** What to tell someone whose edit is over a limit, by field. */
export const STORY_LIMITS: Partial<Record<keyof StoryPatch, string>> = {
	tags: "Best for questions about: keep each one under 80 characters, and no more than 20.",
	anchors: "Anchors: keep each one under 200 characters, and no more than 10.",
	doNotClaim:
		"Do not claim: keep each one under 300 characters, and no more than 20.",
};
export type StoryPatch = z.infer<typeof StoryPatchSchema>;

export type StoryProblem = {
	kind: "no-action" | "table-row";
	title: string;
	line: number;
};

// First label is the one we write; the others are older spellings we accept.
const LABELS = {
	source: ["Source"],
	situation: ["S (Situation)", "Situation"],
	task: ["T (Task)", "Task"],
	action: ["A (Action)", "Action"],
	result: ["R (Result)", "Result"],
	reflection: ["Reflection"],
	tags: ["Best for questions about"],
	provenance: ["Provenance"],
	anchors: ["Anchors"],
	firstLine: ["First line"],
	lastLine: ["Last line"],
	doNotClaim: ["Do not claim"],
} as const satisfies Record<string, readonly string[]>;
type Field = keyof typeof LABELS;

const LIST_SEPARATOR = { tags: ",", anchors: ";", doNotClaim: ";" } as const;
type ListField = keyof typeof LIST_SEPARATOR;
const isListField = (f: Field): f is ListField => f in LIST_SEPARATOR;

const FIELD_LINE = /^([ \t]*(?:[-*+>][ \t]+)?)\*\*([^*]+?):\*\*[ \t]*([^\n]*)$/;

const MAX_ID = 110;

// What ends a paragraph in Markdown, and so a field that runs on: a blank line,
// a heading, a quote, a list, a table, a rule, or the next label.
const STARTS_SOMETHING =
	/^\s*(?:$|#{1,6}(?:\s|$)|>|[-*+]\s|1[.)]\s|\||(?:-\s*){3,}$|(?:\*\s*){3,}$|(?:_\s*){3,}$|=+\s*$)/;
const endsField = (line: string) =>
	STARTS_SOMETHING.test(line) || FIELD_LINE.test(line);

interface Block {
	id: string;
	theme: string;
	title: string;
	/** 0-based line of the heading. */
	start: number;
	/** 0-based line after the last line of the block. */
	end: number;
	fields: Map<Field, { line: number; end: number; value: string }>;
}

function fieldOf(label: string): Field | null {
	for (const [field, labels] of Object.entries(LABELS)) {
		if ((labels as readonly string[]).includes(label)) return field as Field;
	}
	return null;
}

function scan(text: string): { blocks: Block[]; rows: StoryProblem[] } {
	const lines = contentLines(text);
	const blocks: Block[] = [];
	const rows: StoryProblem[] = [];
	const taken = new Set<string>();
	let open: Block | null = null;

	lines.forEach((line, i) => {
		const heading = /^### (.*)$/.exec(line);
		if (heading) {
			const header = (heading[1] ?? "").trim();
			const themed = /^\[([^\]]+)\]\s*(.+)/.exec(header);
			const title = themed?.[2]?.trim() ?? header;
			const base =
				slugify(title).slice(0, MAX_ID).replace(/-+$/, "") || "story";
			let id = base;
			for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
			taken.add(id);
			open = {
				id,
				theme: themed?.[1]?.trim() ?? "",
				title,
				start: i,
				end: i + 1,
				fields: new Map(),
			};
			blocks.push(open);
			return;
		}
		if (isTableRow(line)) {
			open = null;
			const isHeader =
				isTableRow(lines[i + 1] ?? "") && /^[\s|:-]+$/.test(lines[i + 1] ?? "");
			if (!isHeader && !/^[\s|:-]+$/.test(line)) {
				const cells = tableCells(line).filter((c) => c && !/^#?\d+$/.test(c));
				// Block F rows are: number, requirement, story, ...
				rows.push({
					kind: "table-row",
					title: cells[1] ?? cells[0] ?? "",
					line: i + 1,
				});
			}
			return;
		}
		if (/^#{1,2}\s/.test(line)) {
			open = null;
			return;
		}
		if (!open) return;
		if (line.trim()) open.end = i + 1;
		const m = FIELD_LINE.exec(line);
		const field = m?.[2] ? fieldOf(m[2].trim()) : null;
		const value = m?.[3]?.trim() ?? "";
		// The first line with a value wins, as in career-ops.
		if (field && !open.fields.get(field)?.value) {
			const quoted = m?.[1]?.includes(">") ?? false;
			const rest: string[] = [];
			// career-ops does not see an Action that only starts a line lower.
			if (value || field !== "action") {
				for (const next of lines.slice(i + 1)) {
					const inner = quoted ? next.replace(/^\s*>\s?/, "") : next;
					if (endsField(inner)) break;
					rest.push(inner.trim());
				}
			}
			open.fields.set(field, {
				line: i,
				end: i + 1 + rest.length,
				value: [value, ...rest].join(" ").trim(),
			});
		}
	});
	return { blocks, rows };
}

function splitList(field: ListField, value: string): string[] {
	return value
		.split(LIST_SEPARATOR[field])
		.map((v) => v.trim())
		.filter(Boolean);
}

export function parseStoryBank(text: string): {
	stories: Story[];
	problems: StoryProblem[];
} {
	const { blocks, rows } = scan(text);
	const stories: Story[] = [];
	const problems: StoryProblem[] = [];
	for (const b of blocks) {
		const get = (f: Field) => b.fields.get(f)?.value ?? "";
		if (!get("action")) {
			problems.push({ kind: "no-action", title: b.title, line: b.start + 1 });
			continue;
		}
		stories.push(
			StorySchema.parse({
				id: b.id,
				line: b.start + 1,
				theme: b.theme,
				title: b.title,
				source: get("source"),
				situation: get("situation"),
				task: get("task"),
				action: get("action"),
				result: get("result"),
				reflection: get("reflection"),
				provenance: get("provenance"),
				tags: splitList("tags", get("tags")),
				anchors: splitList("anchors", get("anchors")),
				firstLine: get("firstLine"),
				lastLine: get("lastLine"),
				doNotClaim: splitList("doNotClaim", get("doNotClaim")),
			}),
		);
	}
	return {
		stories,
		problems: [...problems, ...rows].sort((a, b) => a.line - b.line),
	};
}

function renderValue(field: Field, value: string | string[]): string {
	if (!Array.isArray(value)) return singleLine(value);
	if (!isListField(field)) return singleLine(value.join(" "));
	const sep = LIST_SEPARATOR[field];
	const other = sep === ";" ? "," : " ";
	return value
		.map((v) => singleLine(v.replaceAll(sep, other)))
		.filter(Boolean)
		.join(`${sep} `);
}

const commentOpenAfter = (text: string) =>
	text.replace(/<!--[\s\S]*?-->/g, "").includes("<!--");

/**
 * Rewrite the given fields of one story. Only the lines that hold those fields
 * change; everything else in the file keeps its bytes.
 */
export function updateStory(
	text: string,
	id: string,
	patch: StoryPatch,
): string {
	const block = scan(text).blocks.find((b) => b.id === id);
	if (!block) throw new Error("There is no story with that id in the bank.");
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const visible = contentLines(text);
	// Keep each line's own ending attached so untouched lines are copied as is.
	const lines = text.split(/(?<=\n)/);
	const added: string[] = [];
	const removed = new Set<number>();

	for (const [key, raw] of Object.entries(patch)) {
		if (raw === undefined) continue;
		const field = key as Field;
		const value = renderValue(field, raw);
		if (field === "action" && !value) {
			throw new Error(
				"The Action line cannot be empty: career-ops would stop seeing the story.",
			);
		}
		const at = block.fields.get(field);
		if (value === (at?.value ?? "")) continue;
		const label = LABELS[field][0];
		if (!at) {
			if (value) added.push(`**${label}:** ${value}${eol}`);
			continue;
		}
		for (let i = at.line; i < at.end; i++) {
			if ((lines[i] ?? "").replace(/\r?\n$/, "") !== visible[i]) {
				throw new Error(
					`The ${label} line has a hidden comment on it. Edit that line in the file so the comment is not lost.`,
				);
			}
			// The new value is one line, so the lines it ran on over go too.
			if (i > at.line || !value) removed.add(i);
		}
		if (!value) continue;
		const ending = /\r?\n$/.exec(lines[at.line] ?? "")?.[0] ?? "";
		const m = FIELD_LINE.exec(visible[at.line] ?? "");
		lines[at.line] = `${m?.[1] ?? ""}**${m?.[2] ?? label}:** ${value}${ending}`;
	}

	// New fields go under the story's last field and any text wrapped onto it.
	let insertAt = Math.max(block.start, ...fieldLines(block)) + 1;
	while (
		insertAt < block.end &&
		/^(?!\s*(?:---|\*\*\*|___)).*\S/.test(visible[insertAt] ?? "")
	) {
		insertAt++;
	}
	while (
		insertAt < lines.length &&
		commentOpenAfter(lines.slice(block.start, insertAt).join(""))
	) {
		insertAt++;
	}
	if (added.length > 0) {
		const last = lines[insertAt - 1] ?? "";
		if (!last.endsWith("\n")) lines[insertAt - 1] = last + eol;
	}
	const next = [
		...lines.slice(0, insertAt).filter((_, i) => !removed.has(i)),
		...added,
		...lines.slice(insertAt),
	].join("");

	// Last line of defence for the user's file: read the result back and refuse
	// it unless this story changed as asked and every other one is the same.
	const wanted = contentsOf(text);
	const target = wanted.blocks.find((b) => b.id === id);
	if (target) {
		for (const [key, raw] of Object.entries(patch)) {
			if (raw !== undefined) {
				target.values[key as Field] = renderValue(key as Field, raw);
			}
		}
	}
	if (JSON.stringify(contentsOf(next)) !== JSON.stringify(wanted)) {
		throw new Error(
			"This edit would change other parts of your story bank, so it was not saved. Edit the file directly.",
		);
	}
	return next;
}

const fieldLines = (b: Block) => [...b.fields.values()].map((f) => f.line);

/** Everything a reader can see in the bank, without line numbers. */
function contentsOf(text: string) {
	const { blocks, rows } = scan(text);
	return {
		rows: rows.map((r) => r.title),
		blocks: blocks.map((b) => ({
			id: b.id,
			theme: b.theme,
			title: b.title,
			values: Object.fromEntries(
				(Object.keys(LABELS) as Field[]).map((f) => [
					f,
					b.fields.get(f)?.value ?? "",
				]),
			) as Record<Field, string>,
		})),
	};
}

export interface CoverageRow {
	id: CompetencyId;
	label: string;
	storyIds: string[];
}

/** Which stories answer which competency. An empty row is a gap. */
export function coverage(stories: Story[]): CoverageRow[] {
	return COMPETENCIES.map(({ id, label }) => ({
		id,
		label,
		storyIds: stories
			.filter((s) => s.tags.some((t) => competencyOf(t) === id))
			.map((s) => s.id),
	}));
}
