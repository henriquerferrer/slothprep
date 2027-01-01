import {
	attemptResult,
	type Progress,
	rateDrill,
	record,
} from "@slothprep/core/schedule";
import { drillRoom } from "./drills.server";
import { workspace } from "./open.server";

const message = (e: unknown) =>
	e instanceof Error ? e.message : "Progress could not be saved.";

/** Adds every finished attempt that progress.json does not have yet. */
function withAttempts(before: Progress): Progress {
	const { drills, attempts } = drillRoom();
	return (
		attempts
			.list()
			.reverse()
			// Opened but never run: nothing was practised.
			.filter((a) => a.finishedAt && a.runs.length > 0)
			.reduce((p, a) => {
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
			}, before)
	);
}

/**
 * Progress with everything finished so far counted in. Counting happens on
 * reading, so an attempt that could not be saved, or was made before career-ops
 * was connected, is picked up the next time anyone looks. Attempts are safe in
 * their own files either way, so a problem is returned and not thrown.
 */
export function readProgress(): {
	progress: Progress | null;
	problem: string | null;
} {
	try {
		const ws = workspace();
		const { progress, problem } = ws.progress();
		if (!progress) return { progress, problem: problem.reason };
		const counted = withAttempts(progress);
		if (counted === progress) return { progress, problem: null };
		try {
			return { progress: ws.updateProgress(withAttempts), problem: null };
		} catch (e) {
			return { progress: counted, problem: message(e) };
		}
	} catch (e) {
		return { progress: null, problem: message(e) };
	}
}
