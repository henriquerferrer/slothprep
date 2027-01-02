import { DESIGN_MINUTES } from "./design-steps";
import type { Item, Kind, Progress, Result } from "./schedule";

// "Ready" as numbers that can be checked. A criterion without data is
// unmeasured, which is not the same as not met.

export interface Criterion {
	id: "drills" | "problems" | "design" | "stories" | "mocks";
	label: string;
	state: "met" | "not-yet" | "unmeasured";
	have: number;
	need: number;
}

const TWO_MINUTES = 120;
const ONE_MINUTE = 60;
const PROBLEM_SECONDS = 25 * 60;
const DESIGN_SECONDS = DESIGN_MINUTES * 60;

const wentWell = (r: Result) => r.rating === "good" || r.rating === "easy";

function levelThreeInTime(r: Result): boolean {
	const first = r.levels?.slice(0, 3) ?? [];
	const sum = (k: "seconds" | "limit") => first.reduce((n, l) => n + l[k], 0);
	return first.length === 3 && sum("seconds") <= sum("limit");
}

export function readiness(p: Progress): Criterion[] {
	const items = (kind: Kind): Item[] =>
		Object.values(p.items).filter((i) => i.kind === kind);
	const results = (kind: Kind): Result[] =>
		items(kind)
			.flatMap((i) => i.history)
			.sort((a, b) => a.at.localeCompare(b.at));
	const judge = (
		id: Criterion["id"],
		label: string,
		need: number,
		measured: Result[],
		passes: (r: Result) => boolean,
	): Criterion => {
		const have = measured.filter(passes).length;
		const state =
			measured.length === 0 ? "unmeasured" : have >= need ? "met" : "not-yet";
		return { id, label, state, have, need };
	};

	return [
		judge(
			"drills",
			"Three levels of a drill within their combined time, in two of your last three",
			2,
			results("drill").slice(-3),
			levelThreeInTime,
		),
		judge(
			"problems",
			"A medium problem alone in 25 minutes, in three of your last four",
			3,
			results("problem")
				.filter((r) => r.difficulty === "medium")
				.slice(-4),
			(r) => r.solved === "alone" && r.seconds <= PROBLEM_SECONDS,
		),
		judge(
			"stories",
			"Six stories told in two minutes each, answering what was asked and true to what you wrote",
			6,
			// The latest full telling; the one-minute exercise is something else.
			items("story").flatMap(
				(i) =>
					i.history.filter((r) => (r.limit ?? 0) !== ONE_MINUTE).at(-1) ?? [],
			),
			(r) => wentWell(r) && r.seconds <= TWO_MINUTES,
		),
		judge(
			"design",
			"One system design finished in 45 minutes and judged a hire, with medium or high confidence",
			1,
			results("design"),
			(r) => wentWell(r) && r.seconds <= DESIGN_SECONDS,
		),
		judge(
			"mocks",
			"A hire, with medium or high confidence, in each of your last two mock interviews of three questions or more",
			2,
			results("mock").slice(-2),
			wentWell,
		),
	];
}
