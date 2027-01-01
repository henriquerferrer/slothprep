import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";
import { type Case, CaseSchema } from "./drill-runner";
import { parseExact } from "./exact-json";

// A drill is a folder in drills/: drill.json, one brief per level, the files
// the user starts from, optional read-only support files, a reference solution
// and tests.json (written by drills/generate.py).

export const DrillFileSchema = z.object({
	/** Place in the list: what to practise first. */
	order: z.number().int().positive(),
	title: z.string().min(1),
	summary: z.string().min(1),
	minutes: z.number().int().positive(),
	levels: z
		.array(
			z.object({
				title: z.string().min(1),
				minutes: z.number().int().positive(),
			}),
		)
		.min(1),
});

export interface SourceFile {
	path: string;
	text: string;
}

export interface DrillLevel {
	title: string;
	minutes: number;
	brief: string;
	cases: Case[];
}

export interface Drill {
	id: string;
	dir: string;
	order: number;
	title: string;
	summary: string;
	minutes: number;
	levels: DrillLevel[];
	/** What the user edits. */
	starter: SourceFile[];
	/** What the user can read but not change. */
	support: SourceFile[];
}

export function loadDrills(root: string): Drill[] {
	return readdirSync(root, { withFileTypes: true })
		.filter(
			(d) => d.isDirectory() && existsSync(join(root, d.name, "drill.json")),
		)
		.map((d) => loadDrill(root, d.name))
		.sort((a, b) => a.order - b.order);
}

function loadDrill(root: string, id: string): Drill {
	const dir = join(root, id);
	const json = (name: string): unknown =>
		parseExact(readFileSync(join(dir, name), "utf8"));
	const meta = DrillFileSchema.parse(json("drill.json"));
	const tests = z
		.array(z.array(CaseSchema).min(1))
		.length(meta.levels.length)
		.parse(json("tests.json"));
	return {
		...meta,
		id,
		dir,
		levels: meta.levels.map((level, i) => ({
			...level,
			brief: readFileSync(join(dir, "levels", `${i + 1}.md`), "utf8"),
			cases: tests[i] ?? [],
		})),
		starter: sourceFiles(join(dir, "starter")),
		support: sourceFiles(join(dir, "support")),
	};
}

export function sourceFiles(dir: string): SourceFile[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true, recursive: true })
		.filter((f) => f.isFile() && f.name.endsWith(".py"))
		.map((f) => {
			const path = join(f.parentPath, f.name);
			return {
				path: relative(dir, path).replaceAll("\\", "/"),
				text: readFileSync(path, "utf8"),
			};
		})
		.sort((a, b) => a.path.localeCompare(b.path));
}

/** Every case of levels 1 to `level`: a later level must not break an earlier. */
export const casesUpTo = (drill: Drill, level: number): Case[] =>
	drill.levels.slice(0, level).flatMap((l) => l.cases);

/** What the browser may see with `unlocked` levels open. */
export function publicDrill(drill: Drill, unlocked: number) {
	return {
		id: drill.id,
		title: drill.title,
		summary: drill.summary,
		minutes: drill.minutes,
		support: drill.support,
		levels: drill.levels.map((l, i) => ({
			title: l.title,
			minutes: l.minutes,
			brief: i < unlocked ? l.brief : null,
			samples:
				i < unlocked
					? l.cases
							.filter((c) => c.sample)
							.map(({ name, commands, expected }) => ({
								name,
								commands,
								expected,
							}))
					: [],
		})),
	};
}
export type PublicDrill = ReturnType<typeof publicDrill>;
