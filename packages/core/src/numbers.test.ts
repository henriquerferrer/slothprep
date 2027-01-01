import { expect, it } from "vitest";
import { numbersIn } from "./numbers";

const values = (t: string) => numbersIn(t).map((n) => [n.value, n.unit]);

it.each([
	["14 million", 14e6, null],
	["14,000,000", 14e6, null],
	["14M", 14e6, null],
	["fourteen million", 14e6, null],
	["12k", 12_000, null],
	["twelve thousand", 12_000, null],
	["two hundred and five", 205, null],
	["forty-two", 42, null],
	["a hundred", 100, null],
	["0.5%", 0.5, "%"],
	["0,5 %", 0.5, "%"],
	["half a percent", 0.5, "%"],
	["zero point two percent", 0.2, "%"],
	["sixty per cent", 60, "%"],
	["€40k", 40_000, null],
	["40,000 euros", 40_000, null],
	["3x", 3, "x"],
	["three times", 3, "x"],
])("reads %j", (text, value, unit) => {
	expect(values(`It was ${text}, then.`)).toEqual([[value, unit]]);
});

it("takes no number from a name or a version", () => {
	expect(values("k8s, S3, v1.2.3 and EC2")).toEqual([]);
});

it.each([
	["two and a half percent", 2.5, "%"],
	["three and a half million", 3.5e6, null],
	["three and a quarter", 3.25, null],
	["twenty twenty-four", 2024, null],
	["nineteen ninety-nine", 1999, null],
	["twenty five", 25, null],
	["a hundred and twenty", 120, null],
])("reads %j the way it is said", (text, value, unit) => {
	expect(values(`It was ${text}, then.`)).toEqual([[value, unit]]);
});

it.each([
	["a million and a half", [[1.5e6, null]]],
	["two thousand three hundred and five", [[2305, null]]],
	["five point two million", [[5.2e6, null]]],
	["two hundred and five thousand", [[205_000, null]]],
	[
		"twenty fifteen-minute calls",
		[
			[20, null],
			[15, null],
		],
	],
	[
		"twenty forty minute sessions",
		[
			[20, null],
			[40, null],
		],
	],
	[
		"ages twenty thirty and forty",
		[
			[20, null],
			[30, null],
			[40, null],
		],
	],
	[
		"twenty twelve percent",
		[
			[20, null],
			[12, "%"],
		],
	],
	[
		"between two thousand and five thousand",
		[
			[2000, null],
			[5000, null],
		],
	],
	["in twenty fifteen", [[2015, null]]],
])("keeps apart what belongs apart: %j", (text, expected) => {
	expect(values(`It was ${text}, then.`)).toEqual(expected);
});

it("does not add two numbers up", () => {
	expect(values("between three and five of us")).toEqual([
		[3, null],
		[5, null],
	]);
});
