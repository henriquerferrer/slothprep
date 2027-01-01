import { describe, expect, it } from "vitest";
import { countWords, measureAnswer, speakingSeconds } from "./measure";

describe("countWords", () => {
	it("leaves out words that only look like a filler or a pronoun", () => {
		const m = measureAnswer(
			"Do you know how? As you know, phase I was done, i.e. live. I knew, you know.",
			{ seconds: 10 },
		);
		expect(m.fillers).toEqual({ "you know": 1 });
		expect(m.i).toBe(1);
	});

	it("counts words of scripts with combining vowel signs", () => {
		expect(countWords("यह मेरी टीम थी")).toBe(4);
	});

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

describe("measureAnswer", () => {
	it("counts words, fillers, hedges, I and we", () => {
		const m = measureAnswer(
			"So, um, I think we sort of fixed it. Uh, you know, I'm sure. I'd say we did. Maybe.",
			{ seconds: 30 },
		);
		expect(m.fillers).toEqual({ um: 1, uh: 1, "you know": 1 });
		expect(m.hedges).toEqual({ "i think": 1, "sort of": 1, maybe: 1 });
		expect(m.i).toBe(3);
		expect(m.we).toBe(2);
		expect(m.words).toBe(19);
		expect(m.seconds).toBe(30);
		expect(m.wordsPerMinute).toBe(38);
	});

	it("does not count words that only look alike", () => {
		const m = measureAnswer(
			"The umbrella likely moved. I like Python. What kind of error? It was the US team. iPhone.",
			{ seconds: 0 },
		);
		expect(m.fillers).toEqual({});
		expect(m.hedges).toEqual({});
		expect(m.we).toBe(0);
		expect(m.i).toBe(1);
		expect(m.wordsPerMinute).toBeNull();
	});

	it("counts like only when it is set off by commas", () => {
		expect(
			measureAnswer("It was, like, slow. Things like that.", { seconds: 1 })
				.fillers,
		).toEqual({ like: 1 });
	});

	it("finds confidential names as whole words, in any case", () => {
		const names = ["Blue Heron", "Ada", "C++ team", " "];
		expect(
			measureAnswer("At blue  heron, adapting was ADA's idea.", {
				seconds: 1,
				names,
			}).names,
		).toEqual(["Blue Heron", "Ada"]);
		expect(measureAnswer("the c++ team", { seconds: 1, names }).names).toEqual([
			"C++ team",
		]);
	});

	it("reads curly apostrophes and an empty answer", () => {
		expect(
			measureAnswer("I’ve done it, we’re done", { seconds: 1 }),
		).toMatchObject({ i: 1, we: 1 });
		expect(measureAnswer("", { seconds: 5 })).toMatchObject({
			words: 0,
			i: 0,
			names: [],
		});
	});
});
