import { DraftStampSchema, TakenSchema } from "@slothprep/core/draft-stamp";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(200) });
const Code = Id.extend({
	files: z.record(z.string().max(200), z.string().max(200_000)),
	stamp: DraftStampSchema,
	taken: z.array(TakenSchema).max(200),
});

const getDrills = createServerFn({ method: "GET" }).handler(async () => {
	const { drillRoom } = await import("./drills.server");
	const { readProgress } = await import("./progress.server");
	const { dueItems } = await import("@slothprep/core/schedule");
	const { localDate } = await import("@slothprep/core/dates");
	const { drills, attempts } = drillRoom();
	const all = attempts.list();
	const { progress } = readProgress();
	const due = progress ? dueItems(progress, localDate(new Date())) : [];
	return drills.map((d) => {
		const mine = all.filter((a) => a.drillId === d.id);
		const alone = mine.filter((a) => !a.assisted);
		return {
			id: d.id,
			title: d.title,
			summary: d.summary,
			minutes: d.minutes,
			levels: d.levels.length,
			attempts: alone.length,
			best: Math.max(0, ...alone.map((a) => a.passed.length)),
			last: alone[0]?.startedAt ?? null,
			due: due.some((i) => i.key === `drill:${d.id}`),
			dueAssisted: due.some((i) => i.key === `assisted:${d.id}`),
			open: attempts.current(d.id, mine) !== null,
		};
	});
});

const getDrill = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { drillRoom } = await import("./drills.server");
		const { drills, attempts } = drillRoom();
		const drill = drills.find((d) => d.id === data.id);
		if (!drill) return null;
		return {
			id: drill.id,
			title: drill.title,
			summary: drill.summary,
			minutes: drill.minutes,
			levels: drill.levels.map(({ title, minutes }) => ({ title, minutes })),
			attempts: attempts.list().filter((a) => a.drillId === drill.id),
			open: attempts.current(drill.id)?.id ?? null,
		};
	});

const getAttempt = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { drillRoom } = await import("./drills.server");
		const { publicDrill, sourceFiles } = await import("@slothprep/core/drills");
		const { join } = await import("node:path");
		const { readProgress } = await import("./progress.server");
		const { attemptKey, schedule } = await import("@slothprep/core/schedule");
		const { drills, attempts } = drillRoom();
		const attempt = attempts.get(data.id);
		const drill = drills.find((d) => d.id === attempt?.drillId);
		if (!attempt || !drill) return null;
		const { progress, problem } = readProgress();
		const key = attemptKey(attempt);
		const item = progress?.items[key];
		const counted = item?.history.some((h) => h.ref === attempt.id);
		return {
			/** When the drill comes back, once this attempt has been counted. */
			due:
				(progress &&
					counted &&
					schedule(progress).find((i) => i.key === key)?.due) ||
				null,
			progressProblem: problem,
			attempt,
			drill: publicDrill(drill, attempt.level),
			files: attempts.files(attempt.id),
			// The solution is only sent once there is nothing left to solve.
			reference: attempt.finishedAt
				? sourceFiles(join(drill.dir, "reference"))
				: null,
			now: new Date().toISOString(),
		};
	});

const getRun = createServerFn({ method: "GET" })
	.validator(Id.extend({ n: z.number().int().positive() }))
	.handler(async ({ data }) => {
		const { drillRoom } = await import("./drills.server");
		return drillRoom().attempts.snapshot(data.id, data.n);
	});

export const startDrill = createServerFn({ method: "POST" })
	.validator(Id.extend({ assisted: z.boolean() }))
	.handler(async ({ data }) => {
		const { drillRoom } = await import("./drills.server");
		return drillRoom().attempts.start(data.id, data.assisted).id;
	});

async function logTaken({ id, taken }: z.infer<typeof Code>) {
	if (taken.length === 0) return;
	const { assistant } = await import("./assistant.server");
	try {
		assistant().take(id, taken);
	} catch {
		// The log is damaged, which the page says. The code is saved all the same.
	}
}

/** `refusal` says why the code was not taken. Any other failure can be retried. */
export const saveDraft = createServerFn({ method: "POST" })
	.validator(Code)
	.handler(async ({ data }) => {
		const { drillRoom, refusalOf } = await import("./drills.server");
		try {
			drillRoom().attempts.save(data.id, data.files, data.stamp);
			await logTaken(data);
			return { refusal: null };
		} catch (e) {
			return { refusal: refusalOf(e) };
		}
	});

export const runTests = createServerFn({ method: "POST" })
	.validator(Code)
	.handler(async ({ data }) => {
		const { drillRoom, refusalOf } = await import("./drills.server");
		try {
			const { attempts } = drillRoom();
			if (data.taken.length > 0) {
				// What was applied comes before the tests of it.
				attempts.save(data.id, data.files, data.stamp);
				await logTaken(data);
			}
			const { results } = await attempts.run(data.id, data.files, data.stamp);
			return { refusal: null, results };
		} catch (e) {
			return { refusal: refusalOf(e), results: null };
		}
	});

export const stopAttempt = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { drillRoom } = await import("./drills.server");
		drillRoom().attempts.finish(data.id);
		const { assistant } = await import("./assistant.server");
		assistant().close(data.id);
	});

const drills = <T>(key: readonly unknown[], queryFn: () => Promise<T>) =>
	queryOptions({ queryKey: ["drills", ...key], queryFn, staleTime: 0 });

export const drillsQuery = drills(["all"], () => getDrills());
export const drillQuery = (id: string) =>
	drills(["one", id], () => getDrill({ data: { id } }));
export const attemptQuery = (id: string) =>
	drills(["attempt", id], () => getAttempt({ data: { id } }));
export const runQuery = (id: string, n: number) =>
	queryOptions({
		...drills(["run", id, n], () => getRun({ data: { id, n } })),
		staleTime: Number.POSITIVE_INFINITY,
	});
