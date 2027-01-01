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
