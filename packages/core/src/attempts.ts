import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { type DraftStamp, place, WrittenBySchema } from "./draft-stamp";
import { type CaseResult, runCases } from "./drill-runner";
import { casesUpTo, type Drill, type SourceFile, sourceFiles } from "./drills";

// Attempts at drills, kept as plain files in slothprep's own state folder:
//   attempts/<id>/attempt.json   what happened
//   attempts/<id>/files/         the code as last saved
//   attempts/<id>/runs/<n>/      the code at each run
//   attempts/<id>/review.json    what Claude said about it, if asked
//   attempts/<id>/assistant.json what was asked of the assistant, if there is one
//   attempts/<id>/ai-review.json what Claude said about how it was used

/** The code was not saved, and trying again will not help. */
export class DraftRefusedError extends Error {
	override name = "DraftRefusedError";
}

export const AttemptSchema = z.object({
	id: z.string(),
	drillId: z.string(),
	/** It began with an assistant to ask. Older ones do not say. */
	assisted: z.boolean().optional(),
	startedAt: z.iso.datetime(),
	finishedAt: z.iso.datetime().nullable(),
	/** The level being worked on, or the last one once finished. */
	level: z.number().int().positive(),
	levelStartedAt: z.iso.datetime(),
	/** Who saved the code last. */
	draft: WrittenBySchema.nullable().default(null),
	passed: z.array(
		z.object({ level: z.number().int().positive(), seconds: z.number().int() }),
	),
	runs: z.array(
		z.object({
			n: z.number().int().positive(),
			at: z.iso.datetime(),
			level: z.number().int().positive(),
			passed: z.number().int(),
			total: z.number().int(),
		}),
	),
});
export type Attempt = z.infer<typeof AttemptSchema>;

export type { DraftStamp };
export type Files = Record<string, string>;
export type Attempts = ReturnType<typeof openAttempts>;

type Beside = "review.json" | "assistant.json" | "ai-review.json";

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_FILE = 200_000;

export function openAttempts(
	stateDir: string,
	drills: readonly Drill[],
	clock: () => Date = () => new Date(),
	python?: string,
) {
	const root = join(stateDir, "attempts");
	const running = new Set<string>();

	const folder = (id: string) => {
		if (!ID.test(id)) throw new Error("There is no such attempt.");
		return join(root, id);
	};
	const drillOf = (id: string) => {
		const drill = drills.find((d) => d.id === id);
		if (!drill) throw new Error("There is no such drill.");
		return drill;
	};

	function get(id: string): Attempt | null {
		try {
			return AttemptSchema.parse(
				JSON.parse(readFileSync(join(folder(id), "attempt.json"), "utf8")),
			);
		} catch {
			return null;
		}
	}
	function need(id: string): Attempt {
		const attempt = get(id);
		if (!attempt) throw new Error("There is no such attempt.");
		return attempt;
	}
	function replace(file: string, text: string) {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(`${file}.tmp`, text);
		renameSync(`${file}.tmp`, file);
	}
	function put(attempt: Attempt): Attempt {
		replace(
			join(folder(attempt.id), "attempt.json"),
			`${JSON.stringify(attempt, null, "\t")}\n`,
		);
		return attempt;
	}

	/** A file kept next to the attempt, or null while there is none. */
	function beside(id: string, name: Beside): string | null {
		const file = join(folder(id), name);
		return existsSync(file) ? readFileSync(file, "utf8") : null;
	}
	function saveBeside(id: string, name: Beside, text: string): void {
		need(id);
		replace(join(folder(id), name), text);
	}
	const review = (id: string) => beside(id, "review.json");
	const saveReview = (id: string, text: string) =>
		saveBeside(id, "review.json", text);

	/** Newest first. A damaged record is left out. */
	function list(): Attempt[] {
		if (!existsSync(root)) return [];
		return readdirSync(root)
			.flatMap((id) => get(id) ?? [])
			.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
	}

	/** Still open, and not so old that it was clearly left behind. */
	const goesOn = (a: Attempt) =>
		!a.finishedAt &&
		clock().getTime() - Date.parse(a.startedAt) <
			drillOf(a.drillId).minutes * 2 * 60_000;
	const leftAt = (a: Attempt) => a.runs.at(-1)?.at ?? a.startedAt;

	/** The attempt that would be continued, if there is one. */
	function current(drillId: string, all = list()): Attempt | null {
		drillOf(drillId);
		return all.find((a) => a.drillId === drillId && goesOn(a)) ?? null;
	}

	/**
	 * Attempts that are over, oldest first. One nobody came back to ended when it
	 * was last run; one that was never run is left out, as nothing was practised.
	 */
	function ended(): (Attempt & { finishedAt: string })[] {
		return list()
			.reverse()
			.filter(
				(a) => a.runs.length > 0 && drills.some((d) => d.id === a.drillId),
			)
			.filter((a) => !goesOn(a))
			.map((a) => ({ ...a, finishedAt: a.finishedAt ?? leftAt(a) }));
	}

	function start(drillId: string, assisted = false): Attempt {
		const drill = drillOf(drillId);
		const all = list();
		const going = current(drillId, all);
		if (going && assisted && !going.assisted) {
			throw new Error(
				"This drill is already open, without an assistant. Reload the page to go on with it. To start with an assistant, end it first.",
			);
		}
		if (going) return going;
		const now = clock();
		for (const open of all) {
			if (open.drillId !== drillId || open.finishedAt) continue;
			// Left open long ago: it ended when it was last run.
			put({ ...open, finishedAt: leftAt(open) });
		}
		const stamp = now.toISOString().slice(0, 19).replace(/\D/g, "");
		let id = `${drillId}-${stamp}`;
		for (let n = 2; existsSync(folder(id)); n++)
			id = `${drillId}-${stamp}-${n}`;
		const at = now.toISOString();
		writeFiles(join(folder(id), "files"), drill.starter);
		return put({
			id,
			drillId,
			assisted,
			startedAt: at,
			finishedAt: null,
			level: 1,
			levelStartedAt: at,
			draft: null,
			passed: [],
			runs: [],
		});
	}

	/** What the attempt began with. */
	const starter = (id: string): Files =>
		toRecord(drillOf(need(id).drillId).starter);

	const files = (id: string): Files =>
		toRecord(sourceFiles(join(folder(id), "files")));

	const snapshot = (id: string, n: number): Files =>
		toRecord(sourceFiles(join(folder(id), "runs", String(Math.trunc(n)))));

	/** Saves the code. Only files the drill starts with can be written. */
	function save(id: string, next: Files, stamp?: DraftStamp): Attempt {
		const attempt = need(id);
		if (attempt.finishedAt) {
			throw new DraftRefusedError("This attempt is finished.");
		}
		const placed = stamp ? place(stamp, attempt.draft) : "next";
		if (placed === "late") return attempt;
		if (placed === "conflict") {
			throw new DraftRefusedError(
				"This code was changed in another tab, so nothing typed here is saved.",
			);
		}
		const allowed = drillOf(attempt.drillId).starter.map((f) => f.path);
		for (const [path, text] of Object.entries(next)) {
			if (!allowed.includes(path)) {
				throw new Error(`${path} is not part of this drill.`);
			}
			if (text.length > MAX_FILE) throw new Error(`${path} is too large.`);
		}
		writeFiles(join(folder(id), "files"), toList(next));
		return stamp
			? put({ ...attempt, draft: { writer: stamp.writer, seq: stamp.seq } })
			: attempt;
	}

	async function run(
		id: string,
		next: Files,
		stamp?: DraftStamp,
	): Promise<{ attempt: Attempt; results: CaseResult[] }> {
		if (running.has(id)) throw new Error("The tests are already running.");
		running.add(id);
		const work = mkdtempSync(join(tmpdir(), "slothprep-run-"));
		try {
			const before = save(id, next, stamp);
			const at = clock();
			const drill = drillOf(before.drillId);
			const code = sourceFiles(join(folder(id), "files"));
			const n = before.runs.length + 1;
			writeFiles(join(folder(id), "runs", String(n)), code);
			writeFiles(work, [...code, ...drill.support]);
			const results = await runCases(work, casesUpTo(drill, before.level), {
				harness: join(drill.dir, "../harness.py"),
				...(python ? { python } : {}),
			});

			const passed = results.filter((r) => r.status === "passed").length;
			// The attempt may have been stopped while the tests ran.
			const now = need(id);
			const attempt: Attempt = {
				...now,
				runs: [
					...now.runs,
					{
						n,
						at: at.toISOString(),
						level: before.level,
						passed,
						total: results.length,
					},
				],
			};
			if (passed === results.length && !attempt.finishedAt) {
				attempt.passed = [
					...attempt.passed,
					{
						level: before.level,
						seconds: Math.round(
							(at.getTime() - Date.parse(before.levelStartedAt)) / 1000,
						),
					},
				];
				if (before.level === drill.levels.length) {
					attempt.finishedAt = at.toISOString();
				} else {
					attempt.level = before.level + 1;
					attempt.levelStartedAt = clock().toISOString();
				}
			}
			return { attempt: put(attempt), results };
		} finally {
			running.delete(id);
			rmSync(work, { recursive: true, force: true });
		}
	}

	function finish(id: string): Attempt {
		const attempt = need(id);
		return attempt.finishedAt
			? attempt
			: put({
					...attempt,
					// Stopped days later, it still ended when it was last run.
					finishedAt: goesOn(attempt) ? clock().toISOString() : leftAt(attempt),
				});
	}

	return {
		list,
		ended,
		get,
		current,
		start,
		starter,
		files,
		snapshot,
		save,
		run,
		finish,
		review,
		saveReview,
		beside,
		saveBeside,
	};
}

const toRecord = (list: SourceFile[]): Files =>
	Object.fromEntries(list.map((f) => [f.path, f.text]));
const toList = (files: Files): SourceFile[] =>
	Object.entries(files).map(([path, text]) => ({ path, text }));

function writeFiles(dir: string, list: SourceFile[]) {
	for (const { path, text } of list) {
		const file = join(dir, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, text);
	}
}
