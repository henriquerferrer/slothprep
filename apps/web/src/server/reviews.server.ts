import {
	type AiReview,
	analyseAiUse,
	parseAiReview,
	reviewAiUse,
	serializeAiReview,
	timelineOf,
} from "@slothprep/core/ai-drill";
import {
	type CodeReview,
	isPoor,
	parseReview,
	reviewCode,
	serializeReview,
} from "@slothprep/core/code-review";
import { env } from "#/env";
import { assistant } from "./assistant.server";
import { drillRoom } from "./drills.server";

const message = (e: unknown) =>
	e instanceof Error ? e.message : "This could not be reviewed.";

/**
 * A review that Claude writes about an attempt. Like scoring, it goes on
 * without the page that asked for it.
 */
function reviewer<R>({
	file,
	parse,
	write,
}: {
	file: "review.json" | "ai-review.json";
	parse: (text: string) => R;
	/** Null when there is nothing to review. */
	write: (id: string) => Promise<string> | null;
}) {
	const running = new Set<string>();
	const failed = new Map<string, string>();
	const read = (id: string): { review: R | null; problem: string | null } => {
		try {
			const text = drillRoom().attempts.beside(id, file);
			return { review: text === null ? null : parse(text), problem: null };
		} catch (e) {
			return { review: null, problem: message(e) };
		}
	};
	return {
		read,
		start(id: string): void {
			if (running.has(id)) return;
			const writing = write(id);
			if (!writing) return;
			running.add(id);
			failed.delete(id);
			writing
				.then((text) => drillRoom().attempts.saveBeside(id, file, text))
				.catch((e) => {
					failed.set(id, message(e));
				})
				.finally(() => running.delete(id));
		},
		state(id: string) {
			const { review, problem } = read(id);
			return {
				running: running.has(id),
				problem: failed.get(id) ?? problem,
				review,
			};
		},
	};
}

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

const ofCode = reviewer<CodeReview>({
	file: "review.json",
	parse: parseReview,
	write(id) {
		const found = over(id);
		if (!found || !written(id)) return null;
		const { attempt, drill } = found;
		return reviewCode(
			{
				title: drill.title,
				briefs: drill.levels.slice(0, attempt.level).map((l) => l.brief),
				files: drillRoom().attempts.files(id),
				runs: attempt.runs.map(({ level, passed, total }) => ({
					level,
					passed,
					total,
				})),
				reached: attempt.level,
				levels: drill.levels.length,
			},
			{ model: env.SLOTHPREP_GRADER_MODEL },
		).then(serializeReview);
	},
});

/** What happened in a finished attempt with an assistant. */
function used(id: string) {
	const { drills, attempts } = drillRoom();
	const attempt = attempts.get(id);
	const drill = drills.find((d) => d.id === attempt?.drillId);
	if (!attempt?.assisted || !attempt.finishedAt || !drill) return null;
	const events = timelineOf(attempts, assistant().talk(id).events, id);
	return { attempt, drill, events, use: analyseAiUse(events) };
}

const ofUse = reviewer<AiReview>({
	file: "ai-review.json",
	parse: parseAiReview,
	write(id) {
		const found = used(id);
		if (!found || found.use.prompts === 0) return null;
		const { attempt, drill, events } = found;
		return reviewAiUse(
			{
				title: drill.title,
				briefs: drill.levels.slice(0, attempt.level).map((l) => l.brief),
				events,
			},
			{ model: env.SLOTHPREP_GRADER_MODEL },
		).then(serializeAiReview);
	},
});

export const startReview = ofCode.start;
export const startUseReview = ofUse.start;

/** For the schedule: a review of this attempt found something missing. */
export function reviewedPoor(id: string): boolean | null {
	const code = ofCode.read(id);
	const use = ofUse.read(id);
	if (code.problem || use.problem) return null;
	return [code.review, use.review].some((r) => r !== null && isPoor(r));
}

export const reviewState = (id: string) =>
	over(id) && { ...ofCode.state(id), written: written(id) };

/** Null for an attempt without an assistant, and while it is open. */
export function aiUseState(id: string) {
	try {
		const found = used(id);
		return found && { ...ofUse.state(id), use: found.use };
	} catch (e) {
		return { running: false, problem: message(e), review: null, use: null };
	}
}
