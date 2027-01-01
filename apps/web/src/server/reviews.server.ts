import {
	type CodeReview,
	isPoor,
	parseReview,
	reviewCode,
	serializeReview,
} from "@slothprep/core/code-review";
import { env } from "#/env";
import { drillRoom } from "./drills.server";

// Like scoring, this goes on without the page that asked for it.
const running = new Set<string>();
const failed = new Map<string, string>();

const message = (e: unknown) =>
	e instanceof Error ? e.message : "The code could not be reviewed.";

/** An attempt that is over, with its drill. */
function over(id: string) {
	const { drills, attempts } = drillRoom();
	const attempt = attempts.ended().find((a) => a.id === id);
	const drill = drills.find((d) => d.id === attempt?.drillId);
	return attempt && drill ? { attempt, drill } : null;
}

/** There is something to review: the code is not as the drill began. */
function written(id: string): boolean {
	const { drills, attempts } = drillRoom();
	const drill = drills.find((d) => d.id === attempts.get(id)?.drillId);
	const files = attempts.files(id);
	return drill?.starter.some((f) => files[f.path] !== f.text) ?? false;
}

export function startReview(id: string): void {
	const found = over(id);
	if (!found || running.has(id) || !written(id)) return;
	const { attempt, drill } = found;
	const { attempts } = drillRoom();
	running.add(id);
	failed.delete(id);
	reviewCode(
		{
			title: drill.title,
			briefs: drill.levels.slice(0, attempt.level).map((l) => l.brief),
			files: attempts.files(id),
			runs: attempt.runs.map(({ level, passed, total }) => ({
				level,
				passed,
				total,
			})),
			reached: attempt.level,
			levels: drill.levels.length,
		},
		{ model: env.SLOTHPREP_GRADER_MODEL },
	)
		.then((review) => attempts.saveReview(id, serializeReview(review)))
		.catch((e) => {
			failed.set(id, message(e));
		})
		.finally(() => running.delete(id));
}

function readReview(id: string): {
	review: CodeReview | null;
	problem: string | null;
} {
	try {
		const text = drillRoom().attempts.review(id);
		return { review: text === null ? null : parseReview(text), problem: null };
	} catch (e) {
		return { review: null, problem: message(e) };
	}
}

/** For the schedule: the review of this attempt found something missing. */
export function reviewedPoor(id: string): boolean | null {
	const { review, problem } = readReview(id);
	if (problem) return null;
	return review !== null && isPoor(review);
}

export function reviewState(id: string) {
	if (!over(id)) return null;
	const { review, problem } = readReview(id);
	return {
		running: running.has(id),
		problem: failed.get(id) ?? problem,
		review,
		written: written(id),
	};
}
