import { describe, expect, it } from "vitest";
import { readiness } from "./readiness";
import {
	emptyProgress,
	type Kind,
	type Progress,
	type ResultInput,
	record,
} from "./schedule";

let n = 0;
function add(p: Progress, kind: Kind, key: string, r: Partial<ResultInput>) {
	n++;
	return record(
		p,
		{ key: `${kind}:${key}`, kind, title: key },
		{
			ref: `r${n}`,
			at: new Date(Date.UTC(2027, 0, 1, 0, n)).toISOString(),
			rating: "good",
			seconds: 60,
			...r,
		},
	);
}
const state = (p: Progress, id: string) =>
	readiness(p).find((c) => c.id === id);
const lv = (...seconds: number[]) =>
	seconds.map((s) => ({ seconds: s, limit: 600 }));

describe("readiness", () => {
	it("is unmeasured without data, never met or failed", () => {
		for (const c of readiness(emptyProgress())) {
			expect(c).toMatchObject({ state: "unmeasured", have: 0 });
		}
	});

	it("drills: level 3 within its time in two of the last three", () => {
		let p = add(emptyProgress(), "drill", "a", { levels: lv(500, 500, 800) });
		expect(state(p, "drills")).toMatchObject({
			state: "not-yet",
			have: 1,
			need: 2,
		});
		p = add(p, "drill", "b", { levels: lv(500, 500) });
		p = add(p, "drill", "a", { levels: lv(500, 500, 801) });
		expect(state(p, "drills")).toMatchObject({ state: "not-yet", have: 1 });
		p = add(p, "drill", "b", { levels: lv(1, 1, 1, 9999) });
		p = add(p, "drill", "b", { levels: lv(1, 1, 1) });
		expect(state(p, "drills")).toMatchObject({ state: "met", have: 2 });
	});

	it("problems: three of the last four medium ones, alone, in 25 minutes", () => {
		const medium = {
			difficulty: "medium",
			solved: "alone",
			seconds: 1500,
		} as const;
		let p = emptyProgress();
		for (const k of ["a", "b", "c"]) p = add(p, "problem", k, medium);
		p = add(p, "problem", "d", { ...medium, solved: "hint" });
		p = add(p, "problem", "e", { ...medium, difficulty: "easy" });
		expect(state(p, "problems")).toMatchObject({
			state: "met",
			have: 3,
			need: 3,
		});
		p = add(p, "problem", "f", { ...medium, seconds: 1501 });
		expect(state(p, "problems")).toMatchObject({ state: "not-yet", have: 2 });
	});

	it("stories: six whose latest telling fits two minutes", () => {
		let p = emptyProgress();
		for (const k of "abcdef") p = add(p, "story", k, { seconds: 120 });
		expect(state(p, "stories")).toMatchObject({ state: "met", have: 6 });
		p = add(p, "story", "a", { seconds: 121 });
		p = add(p, "story", "b", { seconds: 90, rating: "hard" });
		expect(state(p, "stories")).toMatchObject({ state: "not-yet", have: 4 });
	});

	it("stories: the one-minute exercise does not undo a full telling", () => {
		let p = add(emptyProgress(), "story", "a", { seconds: 110, limit: 120 });
		p = add(p, "story", "a", { seconds: 80, limit: 60, rating: "hard" });
		expect(state(p, "stories")).toMatchObject({ have: 1 });
		p = add(p, "story", "b", { seconds: 50, limit: 60 });
		expect(state(p, "stories")).toMatchObject({ have: 1 });
	});

	it("says everything that a criterion asks for", () => {
		const label = (id: string) => state(emptyProgress(), id)?.label;
		expect(label("design")).toBe(
			"One system design finished in 45 minutes and judged a hire, with medium or high confidence",
		);
		expect(label("stories")).toBe(
			"Six stories told in two minutes each, answering what was asked and true to what you wrote",
		);
	});

	it("design: one finished in 45 minutes", () => {
		let p = add(emptyProgress(), "design", "a", { seconds: 2701 });
		expect(state(p, "design")?.state).toBe("not-yet");
		p = add(p, "design", "a", { seconds: 2700, rating: "again" });
		expect(state(p, "design")?.state).toBe("not-yet");
		p = add(p, "design", "a", { seconds: 2700 });
		expect(state(p, "design")?.state).toBe("met");
	});

	it("mocks: a hire in the last two", () => {
		let p = add(emptyProgress(), "mock", "a", { rating: "easy" });
		p = add(p, "mock", "b", { rating: "hard" });
		expect(state(p, "mocks")).toMatchObject({
			state: "not-yet",
			have: 1,
			need: 2,
		});
		p = add(p, "mock", "c", {});
		p = add(p, "mock", "d", {});
		expect(state(p, "mocks")?.state).toBe("met");
	});
});
