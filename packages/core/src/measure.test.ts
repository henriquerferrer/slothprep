import { describe, expect, it } from "vitest";
import { countWords, speakingSeconds } from "./measure";

describe("countWords", () => {
	it("counts words, not punctuation", () => {
		expect(countWords("It's 0.5% — really, a well-known fact.")).toBe(6);
		expect(countWords("  ")).toBe(0);
	});
});

describe("speakingSeconds", () => {
	it("estimates time at a normal speaking pace", () => {
		expect(speakingSeconds(Array(300).fill("word").join(" "))).toBe(120);
	});
});
