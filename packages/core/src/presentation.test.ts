import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deckProblem, parseDeck, shownText } from "./deck";
import {
	analyseDelivery,
	countTalks,
	interruptAfter,
	openTalks,
	panelQuestion,
	rateTalk,
	reviewOf,
	reviewTalk,
	type Talk,
	type TalkPart,
} from "./presentation";
import { emptyProgress } from "./schedule";
import { bySlide } from "./spoken";

const STUB = fileURLToPath(
	new URL("../test-support/stub-claude.mjs", import.meta.url),
);

describe("parseDeck", () => {
	it("reads slides, titles and notes, and skips front matter", () => {
		const deck = parseDeck(
			"---\nmarp: true\n---\n\n# Moving parcels\n\nA short talk\n\nNote: say hello\nand who I am\n\n---\n\n## The problem\n\n- Lost updates\n\n<!-- Draw it. -->\n",
		);
		expect(deck).toEqual({
			title: "Moving parcels",
			slides: [
				{
					title: "Moving parcels",
					body: "A short talk",
					notes: "say hello\nand who I am",
				},
				{ title: "The problem", body: "- Lost updates", notes: "Draw it." },
			],
		});
	});

	it("does not take a directive for a note or a code line for a new slide", () => {
		const deck = parseDeck(
			"<!-- _class: lead -->\n# One\n\n```yaml\na: 1\n---\nb: 2\n```\n\n---\n\n# Two\n",
		);
		expect(deck.slides.map((s) => s.title)).toEqual(["One", "Two"]);
		expect(deck.slides[0]?.notes).toBe("");
		expect(deck.slides[0]?.body).toContain("b: 2");
	});

	it("starts a slide at every heading when nothing else divides them", () => {
		const deck = parseDeck(
			"# Talk\n\nHello\n\n## First\n\na\n\n### Detail\n\nb\n\n## Second\n\nc",
		);
		expect(deck.slides.map((s) => s.title)).toEqual([
			"Talk",
			"First",
			"Second",
		]);
	});

	it("leaves empty slides out and names one without a heading", () => {
		const deck = parseDeck("\n---\n\n- Only a point\n\n---\n\n---\n\n## End\n");
		expect(deck.slides.map((s) => s.title)).toEqual(["Only a point", "End"]);
		expect(parseDeck("  \n").slides).toEqual([]);
	});

	it("keeps Windows line ends from breaking it", () => {
		expect(parseDeck("# A\r\n\r\n---\r\n\r\n# B\r\n").slides).toHaveLength(2);
	});
});

it("shows what is on a slide without marks, code and pictures", () => {
	const [slide] = parseDeck(
		"## T\n\n- **Two** [queues](https://example.com/a-b)\n\n![Diagram of it](x.png)\n\n```js\nconst a = 1\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |\n",
	).slides;
	expect(slide && shownText(slide)).toBe("Two queues\nA, B\n1, 2");
});

describe("bySlide", () => {
	it("gives each slide its words and its time", () => {
		expect(
			bySlide(
				[
					["Hello", 0.2, 0.6],
					["there.", 0.7, 1.1],
					["Next", 4.9, 5.3],
					["one.", 5.4, 5.8],
				],
				[
					{ slide: 0, at: 0 },
					// Pressed in the middle of the first word of the next slide.
					{ slide: 1, at: 5 },
				],
				9,
			),
		).toEqual([
			{ slide: 0, text: "Hello there.", seconds: 5 },
			{ slide: 1, text: "Next one.", seconds: 4 },
		]);
	});

	it("keeps a slide that was only shown", () => {
		expect(
			bySlide(
				[["Hi.", 0, 1]],
				[
					{ slide: 0, at: 0 },
					{ slide: 1, at: 2 },
					{ slide: 2, at: 3 },
				],
				4,
			),
		).toEqual([
			{ slide: 0, text: "Hi.", seconds: 2 },
			{ slide: 1, text: "", seconds: 1 },
			{ slide: 2, text: "", seconds: 1 },
		]);
	});
});

const slides = parseDeck(`## The problem

- Workers lost delivery updates when they restarted
- Customers saw parcels that never moved
- 0.5% of all updates were gone

---

## What changed

- Lost updates fell from 0.5% to zero
- 14 million messages in the first 3 months
- p99 latency down 40%
`).slides;
const said = (...texts: string[]): TalkPart[] =>
	texts.map((text, slide) => ({ slide, text, seconds: 30, question: null }));
const first = (text: string) =>
	analyseDelivery(slides, said(text), { minutes: 10 }).slides[0];

describe("reading a slide aloud", () => {
	it.each([
		"Workers lost delivery updates when they restarted. Customers saw parcels that never moved. 0.5% of all updates were gone.",
		"Um, so workers lost delivery updates when they restarted, and customers saw, uh, parcels that never moved, and half a percent of all updates were gone.",
		// One word misheard, and something said around it.
		"Okay, the problem. Workers lost the livery updates when they restarted. Customers saw parcels that never moved. 0.5 percent of all updates were gone. That was the state of things when I came in, and nobody was happy about it at all.",
	])("is noticed: %s", (text) => {
		expect(first(text)).toMatchObject({ readAloud: true });
	});

	it.each([
		"Every time we deployed, a few updates just vanished, and a customer would look at a parcel that had been sitting in the same place for days. One in two hundred, and we only knew because people called us.",
		"When a worker restarted, whatever it held in memory was gone. So the customers were looking at parcels that did not move on the map, and about half a percent of the updates never arrived.",
		"",
	])("is not confused with talking about it: %s", (text) => {
		expect(first(text)).toMatchObject({ readAloud: false });
	});

	it("says nothing about a slide with hardly any words", () => {
		const short = parseDeck("# Title\n\nThank you all").slides;
		expect(
			analyseDelivery(short, said("Title. Thank you all."), { minutes: 5 })
				.slides[0],
		).toMatchObject({ read: null, readAloud: false });
	});

	it("does not count reading the heading", () => {
		const s = parseDeck(
			"## What I would do next year if they let me do it\n\nMove the report into the alerting so nobody has to read it",
		).slides;
		expect(
			analyseDelivery(
				s,
				said("What I would do next year if they let me do it. Alerts."),
				{ minutes: 5 },
			).slides[0],
		).toMatchObject({ read: 0 });
	});
});

describe("numbers said and shown", () => {
	const second = (text: string) =>
		analyseDelivery(slides, said("", text), { minutes: 10 }).slides[1];

	it.each([
		["latency went down by fifty percent", "40%", "50"],
		[
			"We handled 12 million messages in that time.",
			"14 million",
			"12 million",
		],
		["That was in the first two months.", "3 months", "two months"],
	])("finds a contradiction: %s", (text, shown, spoken) => {
		const conflicts = second(text)?.conflicts ?? [];
		expect(conflicts).toHaveLength(1);
		expect(conflicts[0]?.shown).toContain(shown);
		expect(conflicts[0]?.said).toContain(
			spoken === "50" ? "fifty percent" : spoken,
		);
	});

	it.each([
		"p99 latency is down forty percent",
		"Latency went down from 50 milliseconds, so 40%.",
		"14 million messages and not one was lost",
		"almost 14.2 million messages",
		"It took a team of four, and 2 reviewers.",
		"Half of them came on a Monday, 50% I think.",
		"We lost 0.5% of our updates before.",
	])("leaves these alone: %s", (text) => {
		expect(second(text)?.conflicts).toEqual([]);
	});

	it("lists what was shown and never said", () => {
		expect(
			second("Lost updates went from half a percent to zero.")?.unsaid,
		).toEqual(["14 million", "3", "40%"]);
	});
});

describe("the whole talk", () => {
	it("adds up time, pace and fillers, without the answers", () => {
		const d = analyseDelivery(
			slides,
			[
				...said(
					"um one two three four five six seven eight nine ten eleven",
					"one two three four five six seven eight nine ten eleven twelve",
				),
				{ slide: 1, text: "uh yes", seconds: 100, question: "Why?" },
			],
			{ minutes: 2 },
		);
		expect(d).toMatchObject({
			words: 24,
			seconds: 60,
			limit: 120,
			wordsPerMinute: 24,
			fillers: { um: 1 },
			spoken: true,
		});
	});

	it("does not measure the pace of what was typed", () => {
		const d = analyseDelivery(
			slides,
			[{ slide: 0, text: "one two three", seconds: null, question: null }],
			{ minutes: 2 },
		);
		expect(d).toMatchObject({ spoken: false, wordsPerMinute: null });
		expect(d.seconds).toBe(1);
	});

	it("joins two visits to the same slide and notices a skipped one", () => {
		const d = analyseDelivery(
			slides,
			[
				{ slide: 0, text: "one two", seconds: 10, question: null },
				{ slide: 1, text: "", seconds: 1, question: null },
				{ slide: 0, text: "three", seconds: 5, question: null },
			],
			{ minutes: 2 },
		);
		expect(d.slides[0]).toMatchObject({
			words: 3,
			seconds: 15,
			skipped: false,
		});
		expect(d.slides[1]).toMatchObject({ words: 0, skipped: true });
	});
});

it("spreads the interruptions and never puts one after the last slide", () => {
	expect(interruptAfter(6, 2)).toEqual([2, 3]);
	expect(interruptAfter(10, 1)).toEqual([5]);
	expect(interruptAfter(2, 3)).toEqual([0]);
	expect(interruptAfter(1, 2)).toEqual([]);
	expect(interruptAfter(8, 0)).toEqual([]);
});

const talk = {
	id: "11111111-1111-4111-8111-111111111111",
	deck: "moving",
	title: "Moving parcels",
	at: "2026-11-20T10:00:00.000Z",
	minutes: 10,
	audience: "two engineers",
	slides,
	parts: [
		...said(
			"Every time we deployed, a few updates just vanished.",
			"Now nothing is lost any more.",
		),
		{
			slide: 1,
			text: "I compared both sides every day.",
			seconds: 12,
			question: "How do you know?",
		},
	],
	review: null,
};
const verdict = {
	takeaway: "Updates are not lost any more.",
	clear: "yes" as const,
	points: [
		{
			slide: 1,
			what: "Say what it cost.",
			quote: "a few updates just vanished",
		},
		{ slide: 9, what: "No such slide.", quote: null },
		{ slide: 2, what: "Made up.", quote: "nobody ever said these words" },
		{ slide: 2, what: "I designed the original queue, say so.", quote: null },
	],
	answers: [{ question: 1, status: "solid" as const, gap: null }],
	next: "Start with the customer.",
};

describe("reviewOf", () => {
	it("keeps only points about real slides, with words that were said", () => {
		const r = reviewOf(talk, verdict, {
			retracted: ["I designed the original queue"],
			model: "m",
			at: talk.at,
		});
		expect(r.points).toEqual([
			{
				slide: 1,
				what: "Say what it cost.",
				quote: "a few updates just vanished",
			},
			{ slide: 2, what: "Made up.", quote: null },
		]);
		expect(r.withheld).toBe(1);
		expect(r.answers).toEqual([{ question: 1, status: "solid", gap: null }]);
	});

	it("says so when an answer was not judged", () => {
		const r = reviewOf(
			talk,
			{ ...verdict, answers: [{ question: 7, status: "solid", gap: null }] },
			{ retracted: [], model: "m", at: talk.at },
		);
		expect(r.answers).toEqual([{ question: 1, status: null, gap: null }]);
	});
});

describe("rateTalk", () => {
	const d = analyseDelivery(slides, talk.parts, { minutes: 1 });
	const r = reviewOf(talk, verdict, { retracted: [], model: "m", at: talk.at });
	const rate = (
		delivery: Partial<typeof d> = {},
		review: Partial<typeof r> = {},
		said: { claims?: string[]; names?: string[] } = {},
	) =>
		rateTalk(
			{ ...d, ...delivery },
			{ ...r, ...review },
			{
				claims: [],
				names: [],
				...said,
			},
		);
	const [one, two] = d.slides;
	if (!one || !two) throw new Error("two slides");

	it("follows from what was measured and judged", () => {
		expect(rate()).toBe("easy");
		expect(rate({}, { clear: "no" })).toBe("again");
		expect(rate({}, { clear: "partly" })).toBe("hard");
		expect(rate({ slides: [{ ...one, readAloud: true }, two] })).toBe("hard");
		expect(
			rate({
				slides: [{ ...one, conflicts: [{ shown: "a", said: "b" }] }, two],
			}),
		).toBe("hard");
		expect(rate({ seconds: 67 })).toBe("hard");
		expect(rate({ seconds: 63 })).toBe("good");
		// Done long before the time is up, it is not the talk they asked for.
		expect(rate({ seconds: 25 })).toBe("good");
		expect(rate({}, {}, { claims: ["x"] })).toBe("hard");
		expect(rate({}, {}, { names: ["x"] })).toBe("hard");
		expect(
			rate({}, { answers: [{ question: 1, status: "missed", gap: null }] }),
		).toBe("hard");
		expect(
			rate({}, { answers: [{ question: 1, status: "thin", gap: null }] }),
		).toBe("good");
		expect(rate({ slides: [one, { ...two, skipped: true }] })).toBe("good");
	});
});

describe("countTalks", () => {
	const review = reviewOf(talk, verdict, {
		retracted: [],
		model: "m",
		at: talk.at,
	});
	const nothing = () => ({ retracted: [], names: [] });
	const key = `talk:${talk.deck}`;
	const reviewed = { ...talk, review };

	it("counts a reviewed talk that was never written down", () => {
		const p = countTalks(emptyProgress(), [reviewed], nothing);
		expect(p.items[key]).toMatchObject({ kind: "talk", title: talk.title });
		expect(p.items[key]?.history).toHaveLength(1);
		expect(p.items[key]?.history[0]).toMatchObject({
			ref: talk.id,
			at: talk.at,
			limit: talk.minutes * 60,
		});
	});

	it("does no work for talks that are counted or not reviewed", () => {
		const never = () => {
			throw new Error("asked");
		};
		const p = countTalks(emptyProgress(), [reviewed], nothing);
		expect(countTalks(p, [reviewed, { ...talk, review: null }], never)).toBe(p);
		expect(countTalks(emptyProgress(), [], never)).toEqual(emptyProgress());
	});

	it("calls a deck by the title it had last", () => {
		const other = (id: string, at: string, title: string) => ({
			...reviewed,
			id,
			at,
			title,
		});
		const old = other("a", "2026-12-01T10:00:00.000Z", "Old title");
		const latest = other("b", "2026-12-20T10:00:00.000Z", "New title");
		const title = (...lists: Talk[][]) =>
			lists.reduce((p, l) => countTalks(p, l, nothing), emptyProgress()).items[
				key
			]?.title;
		expect(title([latest, old])).toBe("New title");
		expect(title([latest], [latest, old])).toBe("New title");
	});
});

describe("with Claude", () => {
	it("asks about the slide that was just shown and not the same thing twice", async () => {
		const q = await panelQuestion(
			{
				slides,
				audience: "two engineers",
				parts: talk.parts,
				slide: 0,
				ended: false,
			},
			{ model: "m", bin: STUB },
		);
		expect(q).toContain("The problem");
		expect(q).toContain("2");
	});

	it("reviews a talk", async () => {
		const r = await reviewTalk(talk, {
			model: "m",
			bin: STUB,
			retracted: [],
			rules: "",
		});
		expect(r.takeaway).not.toBe("");
		expect(r.answers).toHaveLength(1);
	});

	it("refuses an empty talk", async () => {
		await expect(
			reviewTalk(
				{ ...talk, parts: said("", " ") },
				{ model: "m", bin: STUB, retracted: [], rules: "" },
			),
		).rejects.toThrow("Nothing was said");
	});
});

describe("openTalks", () => {
	it("keeps talks, once each, and passes over a damaged file", () => {
		const dir = mkdtempSync(join(tmpdir(), "sloth-talks-"));
		const talks = openTalks(dir);
		expect(talks.list()).toEqual([]);
		talks.save(talk);
		talks.save({ ...talk, title: "Sent again" });
		expect(talks.get(talk.id)?.title).toBe("Moving parcels");
		const review = reviewOf(talk, verdict, {
			retracted: [],
			model: "m",
			at: talk.at,
		});
		talks.reviewed(talk.id, review);
		expect(talks.get(talk.id)?.review).toEqual(review);
		writeFileSync(join(dir, "talks", `${"a".repeat(36)}.json`), "{ broken");
		expect(talks.list().map((t) => t.id)).toEqual([talk.id]);
		expect(talks.get("../../etc/passwd")).toBeNull();
	});
});

// From here on: what a reviewer found with ordinary decks and talks.

describe("a talk that fits its slide is not accused", () => {
	const conflicts = (shown: string, text: string) =>
		analyseDelivery(parseDeck(`# S\n\n- ${shown}`).slides, said(text), {
			minutes: 5,
		}).slides[0]?.conflicts;

	it.each([
		[
			"Response time: 200 ms",
			"Response time used to be 900 ms, now it is 200 ms",
		],
		[
			"Response time: 200 ms",
			"Response time used to be 900 ms and it is far lower now",
		],
		[
			"14 million messages in 3 months",
			"In the first three months we moved 14 million messages, and not one message was lost.",
		],
		[
			"Conversion rose 12%",
			"Conversion was 8 percent before, and it rose 12 percent",
		],
		["0.5% of all updates were gone", "99.5% of all updates arrived"],
		["Saves 10 hours a week", "It saves ten hours a week, two hours a day"],
		["Saves 10 hours a week", "It saves two hours a day"],
		["Saves 10 hours a week", "Every month it saves forty hours"],
		["Saves 10 hours a week", "It saves five hundred hours in total"],
		["Latency is 120 ms", "We also set a timeout of 30 ms on the client"],
		[
			"Onboarding takes 15 minutes",
			"Onboarding took 40 minutes when I joined, today it takes a quarter of an hour",
		],
		["9 services moved", "The goal was twelve services"],
		["Latency is 120 ms", "Before the change, latency was 900 ms"],
		["Latency is 120 ms", "Latency was 900 ms before the change"],
		["60% of drivers use it", "Forty percent of drivers do not use it"],
		["Rollout took 6 weeks", "After two weeks we stopped the rollout"],
		["Launched in 2019", "We launched the second version in 2021"],
		["8 interviews", "I did eight interviews. In one interview a driver cried"],
		["8 interviews", "In one interview a driver cried"],
		[
			"Team of 5 engineers",
			"Three engineers did the backend and two engineers did the app",
		],
		["14 million messages", "almost 15 million messages"],
		["14 million messages", "more than 10 million messages"],
		["47% of messages", "about 50 percent of messages"],
		["Latency is 120 ms", "Latency is a hundred and twenty ms"],
		["105 messages were lost", "One hundred and five messages were lost"],
		["14 million messages in 3 months", "We moved about five million a month"],
		[
			"14 million messages in 3 months",
			"We moved five million messages a month",
		],
		["14 million messages in 3 months", "We moved five million in a month"],
		["14 million messages in 3 months", "We moved five million monthly"],
	])("%s / %s", (shown, text) => {
		expect(conflicts(shown, text)).toEqual([]);
	});

	it.each([
		["14 million messages", "that was about 12 million messages"],
		["14 million messages", "more than 20 million messages"],
		["Saves 10 hours a week", "It saves twelve hours a week"],
		["Latency is 120 ms", "Latency is a hundred and fifty ms"],
		["Churn fell 18%", "Churn fell by 28 percent across 18 markets"],
		["9 services moved", "We moved seven services before Christmas"],
		["60% of drivers use it", "Forty percent of drivers use it"],
		["Founded in 2019", "Founded in 2017"],
		["Moved messages in 3 months", "We moved the messages in five months"],
		["Each week we save 10 hours", "It saves twenty hours a week"],
		["Saves 10 hours a week", "It saves us twenty hours"],
		["12 incidents/week", "We had 20 incidents a week"],
		["Costs 300 a month", "It costs five hundred a month"],
		["Incidents: 12 per week", "Incidents are at seven per week"],
		["Deploys went to 40 a day", "Deploys went to ten a day"],
	])("but it still is when it does not: %s / %s", (shown, text) => {
		expect(conflicts(shown, text)).toHaveLength(1);
	});

	it("compares a row of a table by what it is about", () => {
		const row = (text: string, table = "| Errors | 5% | 1% |") =>
			analyseDelivery(
				parseDeck(`# S\n\n| What | Before | After |\n|---|---|---|\n${table}`)
					.slides,
				said(text),
				{ minutes: 5 },
			).slides[0]?.conflicts;
		expect(row("Errors are now at 3 percent")).toEqual([
			{ shown: "Errors, 5%, 1%", said: "Errors are now at 3 percent" },
		]);
		expect(row("Errors are now at 1 percent")).toEqual([]);
		expect(row("Revenue is now up 3 percent")).toEqual([]);
		expect(
			row("Drivers joined at twenty a week", "| Drivers | 300 | |"),
		).toEqual([]);
		expect(row("Services moved at two a day", "| Services | 40 | |")).toEqual(
			[],
		);
		expect(
			row("We set a timeout of 30 ms on the client", "| Latency | 200 ms | |"),
		).toEqual([]);
	});

	it("does not take a number for another one with a different unit", () => {
		const slide = analyseDelivery(
			parseDeck("# S\n\n- 3 engineers\n- Latency down 3%").slides,
			said("Three engineers brought latency down 30 percent"),
			{ minutes: 5 },
		).slides[0];
		expect(slide?.conflicts).toHaveLength(1);
		expect(slide?.unsaid).toEqual(["3%"]);
	});

	it("and no number is missed that was said, or made up from a table", () => {
		const slide = (shown: string, text: string) =>
			analyseDelivery(parseDeck(`# S\n\n${shown}`).slides, said(text), {
				minutes: 5,
			}).slides[0]?.unsaid;
		expect(
			slide("| Checkout | 12 | 340 |\n|---|---|---|", "from 12 to 340"),
		).toEqual([]);
		expect(slide("Down 40%", "it went down by forty")).toEqual([]);
		expect(slide("15 minutes", "in a quarter of an hour")).toEqual([]);
		expect(slide("30 minutes", "within half an hour")).toEqual([]);
		expect(slide("2.5% more", "two and a half percent more")).toEqual([]);
		expect(slide("3.5 million", "three and a half million")).toEqual([]);
		expect(slide("Since 2024", "since twenty twenty-four")).toEqual([]);
	});
});

describe("decks from other programs", () => {
	const titles = (text: string) => parseDeck(text).slides.map((s) => s.title);

	it("knows Slidev's settings of one slide", () => {
		expect(
			titles(
				"---\ntheme: seriph\n---\n\n# One\n\n---\nlayout: two-cols\nclass: text-center\n---\n\n# Two\n\n---\n\n# Three\n",
			),
		).toEqual(["One", "Two", "Three"]);
		// Nobody writes these two slides as settings.
		expect(titles("# A\n\n---\n\nGoal: fewer losses\n\n---\n\n# B\n")).toEqual([
			"A",
			"Goal: fewer losses",
			"B",
		]);
	});

	it("knows settings that start with a remark", () => {
		const titles = (text: string) => parseDeck(text).slides.map((s) => s.title);
		expect(
			titles(
				"---\n# You can also start simply with 'default'\ntheme: seriph\n# some information\ninfo: |\n  ## Starter\n\n  Learn more\nclass: text-center\n---\n\n# Welcome\n\n---\n\n# Two\n",
			),
		).toEqual(["Welcome", "Two"]);
		expect(titles("---\n# Title\n\ntoday: a talk\n---\n# Two\n")).toEqual([
			"Title",
			"Two",
		]);
	});

	it("knows underlined headings", () => {
		const deck = parseDeck(
			"My talk\n=======\n\nHello\n\nThe problem\n-----------\n\nUpdates were lost\n\nWhat I built\n------------\n\nA ledger\n",
		);
		expect(deck.slides.map((s) => s.title)).toEqual([
			"My talk",
			"The problem",
			"What I built",
		]);
		expect(deck.slides[1]?.body).toBe("Updates were lost");
		// Three dashes right below a line divide slides here.
		expect(titles("# A\n\nSome text\n---\n# B\n")).toEqual(["A", "B"]);
	});

	it("does not take a first slide for settings", () => {
		const deck = parseDeck(
			"---\n# Title\n\n- a point\n\nNote: say hello\n\n---\n\n# Two\n",
		);
		expect(deck.slides.map((s) => s.title)).toEqual(["Title", "Two"]);
		expect(deck.slides[0]?.notes).toBe("say hello");
	});

	it("starts a slide at smaller headings when those are all there is", () => {
		expect(titles("# Talk\n\n### One\n\na\n\n### Two\n\nb")).toEqual([
			"Talk",
			"One",
			"Two",
		]);
	});

	it("keeps notes in comments, whatever they start with", () => {
		const notes = (c: string) =>
			parseDeck(`# A\n\n<!--${c}-->\n`).slides[0]?.notes;
		expect(notes(" Note: tell the Tuesday story ")).toBe(
			"Note: tell the Tuesday story",
		);
		expect(notes("\nTiming: two minutes\nthen go on\n")).toContain(
			"two minutes",
		);
		expect(notes("\n_class: lead\npaginate: true\n")).toBe("");
	});

	it.each([
		`<img alt="a > b" src="data:image/png;base64,${"A".repeat(60_000)}" width=40>`,
		`<img src='data:image/png;base64,${"A".repeat(60_000)}'/>`,
		`<div style="background: url(data:image/png;base64,${"A".repeat(60_000)})"></div>`,
	])("leaves out pictures written as HTML", (picture) => {
		const deck = parseDeck(`# One\n\nText\n\n${picture}\n\n---\n\n# Two\n`);
		expect(deck.slides[0]?.body.length).toBeLessThan(100);
		expect(deckProblem(deck)).toBeNull();
	});

	it("leaves pictures inside the text out, and says when a deck is too large", () => {
		const data = `data:image/png;base64,${"A".repeat(60_000)}`;
		const deck = parseDeck(
			`# A\n\n![x](${data})\n\nText ![][image1]\n\n[image1]: <${data}>\n`,
		);
		expect(deck.slides[0]?.body).toContain("Text");
		expect(deck.slides[0]?.body.length).toBeLessThan(100);
		expect(deckProblem(deck)).toBeNull();
		expect(
			parseDeck(`${"long ".repeat(1000)}`).slides[0]?.title.length,
		).toBeLessThanOrEqual(200);
		expect(
			deckProblem(parseDeck(`# A\n\n${"word ".repeat(12_000)}`)),
		).toContain("Slide 1");
		expect(deckProblem(parseDeck("# A\n\n---\n\n".repeat(301)))).toContain(
			"300",
		);
	});
});

it("never says that someone said what only the slide says", () => {
	const point = (what: string) =>
		reviewOf(
			talk,
			{ ...verdict, points: [{ slide: 1, what, quote: null }] },
			{ retracted: [], model: "m", at: talk.at },
		).points.map((p) => p.what);
	expect(
		point("You said “Customers saw parcels that never moved”, so say who."),
	).toEqual([]);
	expect(point("“Customers saw parcels that never moved” is vague.")).toEqual(
		[],
	);
	for (const claim of [
		"On slide 1 you mentioned “Customers saw parcels that never moved”, but not who they were.",
		"On slide 1, you opened with “Customers saw parcels that never moved”.",
		"You keep saying “Customers saw parcels that never moved” on this slide.",
	]) {
		expect(point(claim)).toEqual([]);
	}
	const fine = [
		"Your slide says “Customers saw parcels that never moved”. Say who.",
		"You said “a few updates just vanished”. Say how many.",
		"Your bullet “Customers saw parcels that never moved” needs a number.",
		"The headline above “Customers saw parcels that never moved” says nothing.",
		"The slide says “Customers saw parcels that never moved”, and you can open with who they were.",
	];
	expect(fine.flatMap(point)).toEqual(fine);
});
