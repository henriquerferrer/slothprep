import { attemptResult, rateDrill, record } from "@slothprep/core/schedule";
import { drillRoom } from "./drills.server";
import { workspace } from "./open.server";

const message = (e: unknown) =>
	e instanceof Error ? e.message : "Progress could not be saved.";

/**
 * Counts every finished attempt that is not in progress.json yet, which also
 * picks up drills done before career-ops was connected. The attempt itself is
 * safe either way, so a problem is returned, not thrown.
 */
export function recordAttempts(): string | null {
	const { drills, attempts } = drillRoom();
	const done = attempts
		.list()
		.reverse()
		// Opened but never run: nothing was practised.
		.filter((a) => a.finishedAt && a.runs.length > 0);
	try {
		workspace().updateProgress((before) =>
			done.reduce((p, a) => {
				const drill = drills.find((d) => d.id === a.drillId);
				if (!drill || !a.finishedAt) return p;
				const result = attemptResult(a, drill.levels);
				return record(
					p,
					{ key: `drill:${drill.id}`, kind: "drill", title: drill.title },
					{
						ref: a.id,
						at: a.finishedAt,
						rating: rateDrill(result),
						seconds: result.seconds,
						limit: result.limit,
						levels: result.levels,
					},
				);
			}, before),
		);
		return null;
	} catch (e) {
		return message(e);
	}
}

/** Progress for reading, or why there is none. */
export function readProgress() {
	try {
		const { progress, problem } = workspace().progress();
		return { progress, problem: problem?.reason ?? null };
	} catch (e) {
		return { progress: null, problem: message(e) };
	}
}
