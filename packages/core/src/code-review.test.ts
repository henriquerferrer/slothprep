import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	CODE_RUBRIC,
	type CodeGrade,
	isPoor,
	parseReview,
	reviewCode,
	reviewOf,
	serializeReview,
} from "./code-review";

const files = {
	"solution.py":
		"def simulate(commands):\n    out = []\n    for c in commands:\n        out.append(None)\n    return out\n",
};
const meta = { model: "test", at: "2099-01-01T00:00:00.000Z" };
const grade = (over: Partial<CodeGrade["dimensions"][0]> = {}): CodeGrade => ({
	dimensions: CODE_RUBRIC.map((d) => ({
		id: d.id,
		level: 3,
		why: "It is short and says what it does.",
		places: [],
		...over,
	})),
	next: "Name the data you keep before you write a loop.",
});

describe("a code review", () => {
	it("keeps only line ranges that are in the code, with the lines themselves", () => {
		const r = reviewOf(
			files,
			grade({
				places: [
					{ file: "solution.py", from: 3, to: 4 },
					{ file: "./solution.py", from: 5, to: 5 },
					{ file: "solution.py", from: 4, to: 9 },
					{ file: "solution.py", from: 4, to: 3 },
					{ file: "other.py", from: 1, to: 1 },
				],
			}),
			meta,
		);
		expect(r.dimensions[0]?.places).toEqual([
			{
				file: "solution.py",
				from: 3,
				to: 4,
				code: "    for c in commands:\n        out.append(None)",
			},
			{ file: "solution.py", from: 5, to: 5, code: "    return out" },
		]);
		expect(r.dropped).toBe(3 * CODE_RUBRIC.length);
	});

	it("does not pass on code the model wrote", () => {
		const r = reviewOf(
			files,
			{
				...grade({
					why: "The loop does nothing. Write:\n```python\nreturn [None] * n\n```",
				}),
				next: "Try this.\n    return [None for _ in commands]",
			},
			meta,
		);
		expect(JSON.stringify(r)).not.toContain("return [None");
		expect(r.dimensions[0]?.why).toContain("The loop does nothing.");
		expect(r.next).toBe("Try this.");
		// Names and short expressions from their own code are fine.
		const named = "`out` grows by one in every round, for nothing.";
		expect(
			reviewOf(files, grade({ why: named }), meta).dimensions[0]?.why,
		).toBe(named);
	});

	it("tells the model's code from theirs and from plain words", () => {
		const why = (text: string) =>
			reviewOf(files, grade({ why: text }), meta).dimensions[0]?.why;
		for (const code of [
			"Replace the loop with `return [None for _ in commands]`.",
			"Use out = sorted(x, key=len) here.",
			"- out = [None] * 3",
			"~~~\nx = 1\n~~~",
			"Call heapq.heappush(heap, item) there.",
		]) {
			expect(why(`It works.\n${code}`), code).toBe("It works.");
		}
		for (const fine of [
			"if the key is missing: you return an empty string, but the brief asks for None.",
			"out = [] is rebuilt every time.",
			"`out.append(None)` runs for every command, so this is O(n).",
			"For these sizes: fine.",
		]) {
			expect(why(fine), fine).toBe(fine);
		}
	});

	it("is poor when a dimension is at the lowest level", () => {
		expect(isPoor(reviewOf(files, grade(), meta))).toBe(false);
		const poor = grade();
		const [first] = poor.dimensions;
		if (first) first.level = 1;
		expect(isPoor(reviewOf(files, poor, meta))).toBe(true);
	});

	it("needs every dimension, and survives its file", () => {
		expect(() => reviewOf(files, { ...grade(), dimensions: [] }, meta)).toThrow(
			/expected form/,
		);
		const r = reviewOf(files, grade(), meta);
		expect(parseReview(serializeReview(r))).toEqual(r);
		expect(() => parseReview("{")).toThrow(/damaged/);
	});

	it("asks Claude with numbered lines", async () => {
		const r = await reviewCode(
			{
				title: "Store",
				briefs: ["Keep values."],
				files,
				runs: [{ level: 1, passed: 1, total: 5 }],
				reached: 1,
				levels: 3,
			},
			{
				model: "test",
				bin: fileURLToPath(
					new URL("../test-support/stub-claude.mjs", import.meta.url),
				),
			},
		);
		expect(r.dimensions.flatMap((d) => d.places)).not.toEqual([]);
		expect(r.dropped).toBe(1);
	});
});
