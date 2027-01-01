import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	checkTelling,
	MODES,
	missingNumbers,
	questionFor,
	rateTelling,
	type Telling,
	tellingOf,
} from "./rehearse";
import { parseStoryBank } from "./stories";

const [story] = parseStoryBank(`### [Reliability] The queue
**S (Situation):** A queue at Lumen Parcel lost one in two hundred updates.
**A (Action):** I added a ledger and replayed a day of traffic.
**R (Result):** Loss went from 0.5% to zero across 14 million messages.
**Best for questions about:** reliability, ownership
**Do not claim:** that I designed the original queue
`).stories;
if (!story) throw new Error("no story");

const verdict = {
	answered: "yes" as const,
	kept: ["The ledger"],
	missing: [],
	changed: [],
	next: "Open with the loss.",
};
const telling = (text: string, over: Partial<typeof verdict> = {}) =>
	tellingOf(
		story,
		{ mode: "recall", question: "Tell it.", text, seconds: null },
		{ ...verdict, ...over },
		[],
	);
const good =
	"We lost 0.5% of updates. I added a ledger. Then zero across 14 million.";

describe("story rehearsal", () => {
	it("has a question and a limit for every mode", () => {
		for (const mode of Object.keys(MODES) as (keyof typeof MODES)[]) {
			expect(MODES[mode].seconds).toBeGreaterThan(0);
			if (mode !== "hostile") expect(questionFor(mode, story, 0)).toBeTruthy();
		}
		expect(questionFor("recall", story, 0)).toContain("The queue");
		expect(questionFor("cold", story, 0)).not.toContain("The queue");
		// Reframing asks for something the story is not filed under.
		expect(questionFor("reframe", story, 0)).not.toBe(
			questionFor("cold", story, 0),
		);
		expect(questionFor("reframe", story, 1)).not.toBe(
			questionFor("reframe", story, 0),
		);
	});

	it("finds the numbers that were left out", () => {
		expect(missingNumbers(story, good)).toEqual([]);
		expect(missingNumbers(story, "It went to zero.")).toEqual([
			"0.5%",
			"14 million",
		]);
		// Said out loud, and typed the way it was said.
		for (const t of [
			"from half a percent, 14 million",
			"0.50% across fourteen million",
			"0.5 percent of 14,000,000",
		]) {
			expect(missingNumbers(story, t), t).toEqual([]);
		}
		expect(missingNumbers(story, "0.5 people, 14 million")).toEqual(["0.5%"]);
	});

	it("rates in code: content, changes, claims and time", () => {
		const rate = (t: Telling) => rateTelling(t);
		expect(rate(telling(good))).toBe("easy");
		expect(rate(telling(good, { missing: ["The replay"] as never[] }))).toBe(
			"good",
		);
		expect(rate(telling(good, { answered: "partly" as "yes" }))).toBe("hard");
		expect(rate(telling(good, { answered: "no" as "yes" }))).toBe("again");
		expect(rate(telling(`${good} ${"word ".repeat(400)}`))).toBe("hard");
		const claimed = telling(`${good} I designed the original queue.`);
		expect(claimed.claims).toEqual(["that I designed the original queue"]);
		expect(rate(claimed)).toBe("hard");
		const honest = telling(
			`${good} I did not design the original queue, I joined later.`,
		);
		expect(honest.claims).toEqual([]);
	});

	it("never advises a claim the user took back", () => {
		const t = tellingOf(
			story,
			{ mode: "recall", question: "", text: "I added a ledger.", seconds: 60 },
			{
				...verdict,
				kept: ["The ledger", "You designed the original queue"],
				missing: [
					"The loss went to zero across 14 million messages",
					"Half a percent was lost",
				],
				changed: [
					{
						said: "I added a ledger",
						story: "You designed the original queue",
					},
				],
				next: "Say that the loss went to zero across 14 million messages.",
			},
			["Loss went to zero across 14 million messages"],
		);
		expect(t.next).toBe("");
		expect(t.missing).toEqual(["Half a percent was lost"]);
		expect(t.kept).toEqual(["The ledger"]);
		expect(t.changed).toEqual([]);
		// Its number is not asked for, the other one still is.
		expect(t.numbers).toEqual(["0.5%"]);
		expect(t.withheld).toBe(4);
	});

	it("does not rate someone down for leaving such a claim out", () => {
		const t = tellingOf(
			story,
			{
				mode: "recall",
				question: "",
				text: "We lost 0.5% and I added a ledger.",
				seconds: 60,
			},
			{ ...verdict, missing: ["Zero loss across 14 million messages"] },
			["Loss went to zero across 14 million messages"],
		);
		expect(rateTelling(t)).toBe("easy");
	});

	it.each([
		["I cut hosting costs by 40%.", "Cut hosting costs"],
		["Hosting costs fell 40%.", "Cut hosting costs by 40%"],
	])(
		"never asks for a number that belongs to such a claim: %s",
		(result, claim) => {
			const t = tellingOf(
				{ ...story, result: `${result} Nobody was paged in 3 months.` },
				{ mode: "recall", question: "", text: "It got cheaper.", seconds: 60 },
				{
					...verdict,
					missing: [
						"40% lower hosting costs",
						"The 40% cost reduction",
						"The 3 months",
					],
					changed: [{ said: "It got cheaper", story: "Costs fell 40%" }],
					next: "Say the 40% saving.",
				},
				[claim],
			);
			expect(t.numbers).toEqual(["3"]);
			expect(t.missing).toEqual(["The 3 months"]);
			expect(t.changed).toEqual([]);
			expect(t.next).toBe("");
		},
	);

	it("bans no number that only stands near such a claim", () => {
		const t = tellingOf(
			{
				...story,
				result:
					"I designed the queue and loss went from 0.5% to zero across 14 million messages.",
			},
			{ mode: "recall", question: "", text: "It went well.", seconds: 60 },
			{ ...verdict, missing: ["Loss fell from 0.5%"], next: "Say one number." },
			["I designed the queue"],
		);
		expect(t.numbers).toEqual(["0.5%", "14 million"]);
		expect(t.missing).toEqual(["Loss fell from 0.5%"]);
		const u = tellingOf(
			{ ...story, result: "Cut costs for one customer." },
			{ mode: "recall", question: "", text: "It went well.", seconds: 60 },
			{ ...verdict, next: "Give one concrete example." },
			["Cut costs"],
		);
		expect(u.next).toBe("Give one concrete example.");
	});

	it("still asks for the same number where it is about something else", () => {
		const t = tellingOf(
			{ ...story, result: "Loss fell by 40%." },
			{ mode: "recall", question: "", text: "It fell.", seconds: 60 },
			{ ...verdict, missing: ["The 40%"] },
			["Cut hosting costs by 40%"],
		);
		expect(t.numbers).toEqual(["40%"]);
		expect(t.missing).toEqual(["The 40%"]);
	});

	it("warns about a claim from the list of retracted ones", () => {
		const t = tellingOf(
			story,
			{
				mode: "recall",
				question: "",
				text: `${good} I led a team of twelve.`,
				seconds: 60,
			},
			verdict,
			["Led a team of twelve"],
		);
		expect(t.claims).toEqual(["Led a team of twelve"]);
		expect(rateTelling(t)).toBe("hard");
	});

	it("rates a story that was told differently as hard", () => {
		const t = telling(good, {
			changed: [{ said: "I added a ledger", story: "No ledger" }] as never[],
		});
		expect(rateTelling(t)).toBe("hard");
	});

	it("drops a change that quotes something not said", () => {
		const t = telling(good, {
			changed: [
				{ said: "Then zero across 14 million", story: "same" },
				{ said: "we hired forty people", story: "no" },
			] as never[],
		});
		expect(t.changed.map((c) => c.said)).toEqual([
			"Then zero across 14 million",
		]);
	});

	it("takes the spoken time when there is one, else estimates it", () => {
		expect(telling(good).seconds).toBe(6);
		expect(
			tellingOf(
				story,
				{ mode: "recall", question: "", text: good, seconds: 200 },
				verdict,
				[],
			).seconds,
		).toBe(200);
	});

	it("asks Claude to compare", async () => {
		const bin = fileURLToPath(
			new URL("../test-support/stub-claude.mjs", import.meta.url),
		);
		const t = await checkTelling(
			story,
			{ mode: "recall", question: "Tell it.", text: good, seconds: null },
			{ model: "test", bin, retracted: [], rules: "" },
		);
		expect(t.next).toBeTruthy();
		await expect(
			checkTelling(
				story,
				{ mode: "recall", question: "Tell it.", text: " ", seconds: null },
				{ model: "test", bin, retracted: [], rules: "" },
			),
		).rejects.toThrow(/Nothing was told/);
	});
});
