import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	coverage,
	parseStoryBank,
	type StoryPatch,
	updateStory,
} from "./stories";

const BANK = readFileSync(
	new URL(
		"../../../fixtures/career-ops/interview-prep/story-bank.md",
		import.meta.url,
	),
	"utf8",
);

const lineOf = (text: string) =>
	BANK.split("\n").findIndex((l) => l.includes(text)) + 1;
const patch = (p: StoryPatch) => p;

describe("parseStoryBank", () => {
	const bank = parseStoryBank(BANK);

	it("reads stories with their fields", () => {
		expect(bank.stories.map((s) => s.id)).toEqual([
			"the-queue-that-ate-tuesday",
			"saying-no-to-the-rewrite",
			"six-weeks-to-a-pilot",
		]);
		expect(bank.stories[0]).toMatchObject({
			theme: "Reliability",
			title: "The queue that ate Tuesday",
			source: "Report #001 — Northwind Robotics — Senior Platform Engineer",
			tags: ["debugging", "reliability", "ownership"],
			anchors: [
				"1 in 200 lost",
				"ledger in and out",
				"ack before write",
				"14 million clean",
				"count first",
			],
			doNotClaim: ["that I designed the original queue"],
		});
	});

	it("ignores example stories in comments and fences", () => {
		const fenced = "```\n### [X] Fake\n**A (Action):** no\n```\n";
		expect(parseStoryBank(fenced).stories).toEqual([]);
		expect(bank.stories.some((s) => s.title === "Story Title")).toBe(false);
	});

	it("reports what career-ops cannot see instead of dropping it", () => {
		expect(bank.problems).toEqual([
			{
				kind: "no-action",
				title: "The migration I rolled back twice",
				line: lineOf("### [Failure]"),
			},
			{
				kind: "table-row",
				title: "Growing two juniors",
				line: lineOf("Growing two juniors"),
			},
		]);
	});

	it("ends a story at a table row or a heading", () => {
		const s = parseStoryBank(
			"### A\n**A (Action):** did\n| x | y |\n**R (Result):** not mine\n",
		).stories[0];
		expect(s?.result).toBe("");
	});

	it("accepts the short labels older entries use", () => {
		const s = parseStoryBank("### T\n- **Situation:** s\n- **Action:** a\n")
			.stories[0];
		expect(s).toMatchObject({ situation: "s", action: "a" });
	});

	it("does not borrow the next line for an empty field", () => {
		const s = parseStoryBank("### T\n**S (Situation):**\n**A (Action):** a\n")
			.stories[0];
		expect(s?.situation).toBe("");
	});

	it("gives stories with the same title different ids", () => {
		const b = parseStoryBank(
			"### T\n**A (Action):** a\n### T\n**A (Action):** b\n",
		);
		expect(b.stories.map((s) => s.id)).toEqual(["t", "t-2"]);
	});
});

describe("updateStory", () => {
	it("changes one field and leaves every other byte alone", () => {
		const next = updateStory(
			BANK,
			"saying-no-to-the-rewrite",
			patch({ result: "Latency fell 60% with no rewrite." }),
		);
		expect(next).toBe(
			BANK.replace(
				"The spike cut latency by 60% without a rewrite and both engineers led the follow up.",
				"Latency fell 60% with no rewrite.",
			),
		);
	});

	it("adds slothprep fields after the last field of the story", () => {
		const next = updateStory(
			BANK,
			"six-weeks-to-a-pilot",
			patch({
				anchors: ["one ward", "every Friday"],
				firstLine: "Fixed date.",
			}),
		);
		const story = parseStoryBank(next).stories[2];
		expect(story).toMatchObject({
			anchors: ["one ward", "every Friday"],
			firstLine: "Fixed date.",
		});
		expect(next).toContain(
			"**Best for questions about:** ambiguity, prioritization, customer-focus\n**Anchors:** one ward; every Friday\n**First line:** Fixed date.\n\n### [Failure]",
		);
	});

	it("removes a slothprep field when it is emptied", () => {
		const next = updateStory(
			BANK,
			"the-queue-that-ate-tuesday",
			patch({ doNotClaim: [] }),
		);
		expect(next).not.toContain("Do not claim");
	});

	it("keeps CRLF line endings", () => {
		const crlf = BANK.replaceAll("\n", "\r\n");
		const next = updateStory(
			crlf,
			"saying-no-to-the-rewrite",
			patch({ lastLine: "Spike first." }),
		);
		expect(next.replaceAll("\r\n", "")).not.toContain("\n");
	});

	it("keeps a value with replacement patterns and newlines on one line", () => {
		const next = updateStory(
			BANK,
			"saying-no-to-the-rewrite",
			patch({ task: "cost $& and $1\n### [X] Injected\n| a | b |" }),
		);
		const b = parseStoryBank(next);
		expect(b.stories).toHaveLength(3);
		expect(b.stories[1]?.task).toBe(
			"cost $& and $1 ### [X] Injected | a | b |",
		);
	});

	it("refuses to empty the Action line or edit an unknown story", () => {
		expect(() =>
			updateStory(BANK, "six-weeks-to-a-pilot", patch({ action: " " })),
		).toThrow(/Action/);
		expect(() => updateStory(BANK, "nope", patch({ task: "x" }))).toThrow(
			/no story/i,
		);
	});
});

describe("updateStory never damages the rest of the bank", () => {
	const A = "**A (Action):**";

	it("gives every story its own id, even when titles look like ids", () => {
		const text = `### T\n${A} one\n### T\n${A} two\n### T 2\n${A} three\n`;
		const ids = parseStoryBank(text).stories.map((s) => s.id);
		expect(new Set(ids).size).toBe(3);
		const next = updateStory(text, ids[2] ?? "", { action: "changed" });
		expect(parseStoryBank(next).stories.map((s) => s.action)).toEqual([
			"one",
			"two",
			"changed",
		]);
	});

	it.each([
		[
			"opens",
			`### S\n${A} a\n**R (Result):** old <!-- draft:\n### Old\n${A} hidden\n-->\n`,
		],
		[
			"closes",
			`### S\n${A} a\n<!-- note\n--> **R (Result):** old\n### B\n${A} b <!-- x -->\n`,
		],
		["sits beside", `### S\n${A} a\n**R (Result):** old <!-- keep me -->\n`],
	])("refuses to rewrite a line where a comment %s", (_n, text) => {
		expect(() => updateStory(text, "s", { result: "new" })).toThrow(/comment/);
	});

	it("adds new fields after a comment that is still open", () => {
		const text = `### S\n${A} a <!-- verify\nthis -->\n\n### B\n${A} b\n`;
		const next = updateStory(text, "s", { firstLine: "Hi." });
		expect(parseStoryBank(next).stories[0]?.firstLine).toBe("Hi.");
		expect(next).toContain("<!-- verify\nthis -->");
	});

	it("repairs a story that has no Action line", () => {
		const next = updateStory("### S\n**R (Result):** r\n", "s", {
			action: "b",
		});
		expect(parseStoryBank(next).stories[0]).toMatchObject({
			action: "b",
			result: "r",
		});
	});

	it("ignores fields whose value has not changed", () => {
		const text = `### S\n${A} a\n**R (Result):** r <!-- check -->\n`;
		const next = updateStory(text, "s", { action: "b", result: "r" });
		expect(next).toBe(text.replace("a\n", "b\n"));
	});

	it("keeps new fields with their story, above a separator", () => {
		const text = `### S\n${A} a\n\n---\n\n### B\n${A} b\n`;
		expect(updateStory(text, "s", { firstLine: "Hi." })).toBe(
			`### S\n${A} a\n**First line:** Hi.\n\n---\n\n### B\n${A} b\n`,
		);
	});

	it("reads a field that runs on over several lines, and replaces all of it", () => {
		const text = `### S\n${A} a\n**R (Result):** Errors fell by half and\nthe team kept the alerts.\n\nA loose note.\n`;
		expect(parseStoryBank(text).stories[0]?.result).toBe(
			"Errors fell by half and the team kept the alerts.",
		);
		expect(updateStory(text, "s", { result: "Fell by 52%." })).toBe(
			`### S\n${A} a\n**R (Result):** Fell by 52%.\n\nA loose note.\n`,
		);
		expect(updateStory(text, "s", { result: "" })).toBe(
			`### S\n${A} a\n\nA loose note.\n`,
		);
		expect(updateStory(text, "s", { action: "b" })).toBe(
			text.replace(`${A} a`, `${A} b`),
		);
	});

	it.each([
		"**60%** and shipped it.",
		"*sixty* percent",
		"-15% in a month",
		"#1 in the region",
		"2024. Then we grew",
		"+3 points",
	])("reads on over a line that starts with %s", (rest) => {
		const text = `### S\n${A} I cut latency by\n${rest}\n\nA note.\n`;
		expect(parseStoryBank(text).stories[0]?.action).toBe(
			`I cut latency by ${rest}`,
		);
		expect(updateStory(text, "s", { action: "NEW" })).toBe(
			`### S\n${A} NEW\n\nA note.\n`,
		);
	});

	it("reads a quoted field to its end", () => {
		const text = `### S\n> ${A} one\n> two\n`;
		expect(parseStoryBank(text).stories[0]?.action).toBe("one two");
		expect(updateStory(text, "s", { action: "x" })).toBe(`### S\n> ${A} x\n`);
	});

	it("reads a field whose text starts on the next line", () => {
		const text = `### S\n**T (Task):**\nI had to decide.\n${A} a\n`;
		expect(parseStoryBank(text).stories[0]?.task).toBe("I had to decide.");
		expect(updateStory(text, "s", { task: "x" })).toBe(
			`### S\n**T (Task):** x\n${A} a\n`,
		);
		// career-ops does not see an Action written like that, so neither do we.
		const hidden = parseStoryBank(`### S\n${A}\nI did it.\n`);
		expect(hidden.problems[0]?.kind).toBe("no-action");
	});

	it("does not take a list or another label for the rest of a field", () => {
		const text = `### S\n${A} a\n- a point\n**R (Result):** r\n**Mood:** good\n> quoted\n`;
		const story = parseStoryBank(text).stories[0];
		expect([story?.action, story?.result]).toEqual(["a", "r"]);
	});

	it("keeps a field that holds an unusual line separator", () => {
		const text = `### S\n${A} one\u2028two\n`;
		expect(parseStoryBank(text).stories[0]?.action).toBe("one\u2028two");
		const next = updateStory(text, "s", { action: "three" });
		expect(next).toBe(`### S\n${A} three\n`);
	});

	it("adds a field although a comment far above was never closed", () => {
		const text = `<!-- old\n\n### S\n${A} a\n\n### B\n${A} b\n`;
		expect(updateStory(text, "s", { firstLine: "Hi." })).toContain(
			`${A} a\n**First line:** Hi.\n\n### B`,
		);
	});

	it("takes the first of two lines with the same label, as career-ops does", () => {
		const text = `### S\n${A} first\n${A} second\n`;
		expect(parseStoryBank(text).stories[0]?.action).toBe("first");
	});

	it("refuses an edit whose result reads differently from what was asked", () => {
		// The comment opens inside the story, so a line added after it is hidden.
		const text = `### S\n${A} a\n**R (Result):** r <!-- open\n\n### B\n${A} b\n`;
		let next = text;
		try {
			next = updateStory(text, "s", { firstLine: "Hi." });
		} catch {
			return;
		}
		const [s, b] = parseStoryBank(next).stories;
		expect([s?.firstLine, b?.firstLine, b?.action]).toEqual(["Hi.", "", "b"]);
	});

	it("gives a very long title an id of a usable length", () => {
		const text = `### ${"long title ".repeat(60)}\n${A} a\n`;
		const id = parseStoryBank(text).stories[0]?.id ?? "";
		expect(id.length).toBeLessThanOrEqual(120);
		expect(updateStory(text, id, { action: "b" })).toContain(`${A} b`);
	});

	it("does not let a value close a stray comment", () => {
		const text = `### C\n${A} c\n**R (Result):** r\n### A\n${A} a\nstray <!-- here\n### B\n${A} b\n`;
		const next = updateStory(text, "c", { result: "5s --> 1s <!-- x" });
		expect(parseStoryBank(next).stories.map((s) => s.title)).toEqual(
			parseStoryBank(text).stories.map((s) => s.title),
		);
		expect(parseStoryBank(next).stories[0]?.result).toBe("5s -- > 1s <! -- x");
	});
});

describe("coverage", () => {
	it("maps tags to competencies and names the gaps", () => {
		const { stories } = parseStoryBank(BANK);
		const grid = coverage(stories);
		const row = (id: string) => grid.find((c) => c.id === id);
		expect(row("conflict")?.storyIds).toEqual(["saying-no-to-the-rewrite"]);
		expect(row("technical-depth")?.storyIds).toEqual([
			"the-queue-that-ate-tuesday",
		]);
		expect(row("failure")?.storyIds).toEqual([]);
	});
});
