import { describe, expect, it } from "vitest";
import { parseExact, sameValue } from "./exact-json";
import { differingLiterals, pythonLiteral } from "./python-literal";

describe("numbers JavaScript cannot hold", () => {
	it("keeps how a number was written when that would be lost", () => {
		expect(parseExact("[1, 1.0, 0.5, 9007199254740993, -0.0, 1e+300]")).toEqual(
			[
				1,
				{ $number: "1.0" },
				0.5,
				{ $number: "9007199254740993" },
				{ $number: "-0.0" },
				1e300,
			],
		);
	});

	it("compares by value, or by type too", () => {
		const same = (a: string, b: string, exact: boolean) =>
			sameValue(parseExact(a), parseExact(b), exact);
		expect(same("1", "1.0", false)).toBe(true);
		expect(same("1", "1.0", true)).toBe(false);
		expect(same('{"a":[1.0]}', '{"a":[1]}', false)).toBe(true);
		expect(same('{"a":[1.0]}', '{"a":[1]}', true)).toBe(false);
		expect(same("9007199254740993", "9007199254740992", false)).toBe(false);
		for (const [a, b] of [
			["true", "1"],
			["null", "0"],
			["[1]", "[1,2]"],
			['{"a":1}', '{"b":1}'],
			['"1"', "1"],
			["[]", "{}"],
		] as const)
			expect(same(a, b, false), `${a} ${b}`).toBe(false);
	});

	it("shows them as Python would", () => {
		expect(pythonLiteral(parseExact("[1.0, 9007199254740993]"))).toBe(
			"[1.0, 9007199254740993]",
		);
	});

	it("shows long values around the place where they differ", () => {
		const long = Array.from({ length: 400 }, (_, i) => i);
		const { expected, got } = differingLiterals(long, long.slice(0, -1));
		expect(expected).toContain("398, 399]");
		expect(got).toContain("398]");
		expect(expected.startsWith("…")).toBe(true);
		expect(expected.length).toBeLessThan(700);
		expect(differingLiterals([1], [2])).toEqual({
			expected: "[1]",
			got: "[2]",
		});
	});
});
