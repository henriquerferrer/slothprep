import { describe, expect, it } from "vitest";
import { measureAnswer } from "./measure";
import { joinSaid, secondsWith, sentenceStream, textOfWords } from "./spoken";

const split = (text: string, size = 4) => {
	const out: string[] = [];
	const stream = sentenceStream((s) => out.push(s));
	for (let i = 0; i < text.length; i += size) {
		stream.push(text.slice(i, i + size));
	}
	stream.end();
	return out;
};

it("hands over each sentence as soon as it is complete", () => {
	const out: string[] = [];
	const stream = sentenceStream((s) => out.push(s));
	stream.push("Good morning, thanks for coming. What did");
	expect(out).toEqual(["Good morning, thanks for coming."]);
	stream.push(" you own?");
	// More could follow without a space: "own?!" or "3.5".
	expect(out).toHaveLength(1);
	stream.end();
	expect(out[1]).toBe("What did you own?");
});

it("does not stop inside a number, an abbreviation or a very short sentence", () => {
	expect(split("It went from 0.2 to 3.5 percent, e.g. in May. Why?")).toEqual([
		"It went from 0.2 to 3.5 percent, e.g. in May.",
		"Why?",
	]);
	expect(split("Hi. I am Dr. Reed from the platform team. Shall we?")).toEqual([
		"Hi. I am Dr. Reed from the platform team.",
		"Shall we?",
	]);
});

it("says nothing when there is nothing to say", () => {
	expect(split(" \n ")).toEqual([]);
	expect(split("One line\n\nAnother line here")).toEqual([
		"One line",
		"Another line here",
	]);
});

it("turns heard words into an answer that can be counted", () => {
	const text = textOfWords([
		["Um,", 0.3, 0.5],
		["so", 0.6, 0.8],
		["I", 0.9, 1],
		["led", 1, 1.2],
		["it.", 1.3, 1.5],
	]);
	expect(text).toBe("Um, so I led it.");
	expect(measureAnswer(text, { seconds: 2 }).fillers).toEqual({ um: 1 });
});

describe("joinSaid", () => {
	const heard = {
		words: [
			["Hello", 1, 1.5],
			["there.", 1.6, 2],
		] as [string, number, number][],
		seconds: 1,
	};

	it("adds what was heard and its time to what was there", () => {
		expect(joinSaid({ text: "", seconds: null }, heard)).toEqual({
			text: "Hello there.",
			seconds: 1,
		});
		expect(joinSaid({ text: "First. ", seconds: 4 }, heard)).toEqual({
			text: "First. Hello there.",
			seconds: 5,
		});
	});

	it("does not call something spoken when nothing was heard", () => {
		const typed = { text: "I typed this", seconds: null };
		expect(joinSaid(typed, { words: [], seconds: 0 })).toEqual(typed);
	});

	it("counts the time that typed words would take", () => {
		const typed = { text: "one two three four five", seconds: null };
		expect(joinSaid(typed, heard).seconds).toBe(3);
	});
});

it("adds the time of what was typed after it was said", () => {
	const said = { text: "one two three four five", seconds: 4 };
	expect(secondsWith(said, "one two three, four five")).toBe(4);
	expect(secondsWith(said, "one two three")).toBe(4);
	expect(
		secondsWith(said, "one two three four five six seven eight nine ten"),
	).toBe(6);
	expect(secondsWith({ text: "", seconds: null }, "typed")).toBeNull();
	expect(secondsWith(said, " ")).toBeNull();
});
