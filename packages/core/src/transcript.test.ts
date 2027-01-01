import { describe, expect, it } from "vitest";
import { readTranscript, splitTurns, toTurns } from "./transcript";

const turns = (text: string, you?: string) => {
	const t = readTranscript(text);
	return toTurns(t, { you: you ?? t.you ?? "" });
};

describe("a pasted transcript", () => {
	it("reads labelled lines and keeps paragraphs", () => {
		expect(
			turns(
				"Interviewer: Why us?\nCandidate: The product.\n\nAnd the team.\nInterviewer: Anything else?\nCandidate: No.",
			),
		).toEqual([
			{
				question: "Why us?",
				competencies: [],
				answer: "The product.\n\nAnd the team.",
			},
			{ question: "Anything else?", competencies: [], answer: "No." },
		]);
	});

	it.each([
		["You said:\nI led it.\nChatGPT said:\nWhy?\nYou said:\nIt broke."],
		["**User:** I led it.\n\n**Assistant:** Why?\n\n**User:** It broke."],
		["[00:01] Me: I led it.\n[00:05] Claude: Why?\n00:09 - Me: It broke."],
		["Me (0:01): I led it.\nClaude (0:05): Why?\nMe (0:09): It broke."],
	])("guesses who is who in %j", (text) => {
		expect(turns(text)).toEqual([
			{ question: "", competencies: [], answer: "I led it." },
			{ question: "Why?", competencies: [], answer: "It broke." },
		]);
	});

	it("does not take a word with a colon for a speaker", () => {
		const text =
			"Dana: What changed?\nSam: Two things.\nFirst: the queue.\nResult: faster.\nDana: Thanks.\nSam: Sure.";
		const t = readTranscript(text);
		expect(t.speakers.map((s) => s.name)).toEqual(["Dana", "Sam"]);
		expect(t.you).toBeNull();
		expect(turns(text, "Sam")[0]?.answer).toBe(
			"Two things.\nFirst: the queue.\nResult: faster.",
		);
	});

	it("keeps a third speaker's words with the interviewer's", () => {
		expect(
			turns(
				"A: One?\nB: Two?\nMe: Yes.\nB: Three?\nMe: No.\nA: Bye.\nB: Bye.",
				"Me",
			),
		).toEqual([
			{ question: "One?\n\nTwo?", competencies: [], answer: "Yes." },
			{ question: "Three?", competencies: [], answer: "No." },
		]);
	});

	const ONE_TWO = [
		{ question: "Why did you leave?", competencies: [], answer: "It broke." },
		{ question: "And then?", competencies: [], answer: "We moved on." },
	];
	it.each([
		[
			"Otter and Teams",
			"Dana Roe  0:03\nWhy did you leave?\n\nSam Lee  0:09\nIt broke.\n\nDana Roe  0:12\nAnd then?\n\nSam Lee  1:00:15\nWe moved on.",
		],
		[
			"Zoom chat",
			"[Dana Roe] 10:02:11\nWhy did you leave?\n[Sam Lee] 10:02:15\nIt broke.\n[Dana Roe] 10:02:20\nAnd then?\n[Sam Lee] 10:02:31\nWe moved on.",
		],
		[
			"Teams captions",
			"WEBVTT\n\n7f2c/12-0\n00:00:01.000 --> 00:00:03.000\n<v Dana Roe>Why did\nyou leave?</v>\n\n7f2c/13-0\n00:00:04.000 --> 00:00:05.000\n<v Sam Lee>It broke.</v>\n\n7f2c/14-0\n00:00:06.000 --> 00:00:07.000\n<v Dana Roe>And then?</v>\n\n7f2c/15-0\n00:00:08.000 --> 00:00:09.000\n<v Sam Lee>We moved on.</v>",
		],
		[
			"Zoom captions",
			"WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nDana Roe: Why did\nyou leave?\n\n2\n00:00:04.000 --> 00:00:05.000\nSam Lee: It broke.\n\n3\n00:00:06.000 --> 00:00:07.000\nDana Roe: And then?\n\n4\n00:00:08.000 --> 00:00:09.000\nSam Lee: We moved on.",
		],
		[
			"times with AM and PM",
			"[10:02 AM] Dana Roe: Why did you leave?\n10:03 a.m. - Sam Lee: It broke.\nDana Roe (10:04 PM): And then?\nSam Lee (10:05 PM): We moved on.",
		],
		[
			"companies after a name",
			"Dana Roe (Acme): Why did you leave?\nSam Lee: It broke.\nDana Roe (Acme): And then?\nSam Lee: We moved on.",
		],
		[
			"one turn each way is enough",
			"Dana Roe: Why did you leave?\nSam Lee: It broke.",
		],
	])("reads %s", (_, text) => {
		const flat = turns(text, "Sam Lee").map((t) => ({
			...t,
			question: t.question.replace("\n", " "),
		}));
		expect(flat).toEqual(ONE_TWO.slice(0, flat.length));
		expect(flat.length).toBeGreaterThan(0);
	});

	it.each([
		["You said\nI led it.\nGemini said\nWhy?\nYou said\nIt broke."],
		["**You**\nI led it.\n\n**ChatGPT**\nWhy?\n\n**You**\nIt broke."],
		["## User\nI led it.\n\n## Assistant\nWhy?\n\n## User\nIt broke."],
	])("reads a name alone on its line in %j", (text) => {
		expect(turns(text).map((t) => [t.question, t.answer])).toEqual([
			["", "I led it."],
			["Why?", "It broke."],
		]);
	});

	it("reads numbered speakers and mixed kinds of names", () => {
		const t = readTranscript("SPEAKER_00: Why?\nSPEAKER_01: It broke.");
		expect(t.speakers.map((s) => s.name)).toEqual(["SPEAKER_00", "SPEAKER_01"]);
		const mixed = readTranscript("Interviewer: Why?\nSam: It broke.");
		expect(mixed.you).toBe("Sam");
	});

	it("does not take the parts of a story for people", () => {
		const story = (n: number) =>
			`Interviewer: Tell me ${n}.\nMe: Sure.\nSituation: It broke.\nAction: I fixed it.\nResult: It works.`;
		const all = turns(`${story(1)}\n${story(2)}`);
		expect(all.map((t) => t.answer)).toEqual(
			[1, 2].map(
				() =>
					"Sure.\nSituation: It broke.\nAction: I fixed it.\nResult: It works.",
			),
		);
	});

	it("gives words back when told that a name is not a person", () => {
		const text =
			"Dana: What did you check?\nSam: Two things.\nLatency: fine.\nDana: And?\nSam: Again.\nLatency: fine.";
		expect(readTranscript(text).speakers).toHaveLength(3);
		const t = readTranscript(text, {
			people: ["Dana", "Sam"],
		});
		expect(toTurns(t, { you: "Sam" })[0]?.answer).toBe(
			"Two things.\nLatency: fine.",
		);
	});

	const heard = (text: string) =>
		readTranscript(text)
			.speakers.filter((s) => s.likely)
			.map((s) => s.name);

	it("does not miss someone who speaks only once", () => {
		const asked =
			"Dana: Why?\nSam: It broke.\nDana: And then?\nSam: We moved on.\nPriya: How did you test it?\nSam: With a canary.";
		expect(heard(asked)).toEqual(["Sam", "Dana", "Priya"]);
		expect(turns(asked, "Sam").at(-1)).toMatchObject({
			question: "How did you test it?",
			answer: "With a canary.",
		});
		const otter =
			"Dana Roe  0:03\nWhy?\n\nSam Lee  0:09\nIt broke.\n\nDana Roe  0:12\nOk.\n\nSam Lee  0:15\nYes.\n\nPriya Shah  0:45\nTell me how.\n\nSam Lee  0:50\nA canary.";
		expect(heard(otter)).toContain("Priya Shah");
		// Could be a person, so it is offered, but not taken for one.
		const maybe = readTranscript(
			"Dana: Why?\nSam: It broke.\nDana: Ok?\nSam: Yes.\nLatency: fine.",
		);
		expect(maybe.speakers.at(-1)).toEqual({
			name: "Latency",
			turns: 1,
			likely: false,
		});
		expect(toTurns(maybe, { you: "Sam" }).at(-1)?.answer).toBe(
			"Yes.\nLatency: fine.",
		);
	});

	it.each([
		["## What I learned"],
		["**Storage**"],
		["**Cost:** low"],
		["- Cost: low"],
		["Cost: low"],
		["key: value"],
		["Deploy 10:30"],
	])("keeps a repeated %j inside the answers of a chat", (line) => {
		const text = `You said:\nFirst.\n${line}\nUse locks.\nChatGPT said:\nAnd then?\nYou said:\nSecond.\n${line}\nUse canaries.`;
		expect(turns(text).map((t) => t.answer)).toEqual([
			`First.\n${line}\nUse locks.`,
			`Second.\n${line}\nUse canaries.`,
		]);
	});

	it.each([
		["headings", "## What I learned"],
		["bullets", "- Cost: low"],
	])("keeps repeated %s apart from names written another way", (_, line) => {
		const text = `Dana: Why?\nSam: One.\n${line}\nDana: And?\nSam: Two.\n${line}`;
		expect(heard(text)).toEqual(["Dana", "Sam"]);
	});

	it.each([
		["a wide colon", "田中：なぜ？\n佐藤：壊れた。", "佐藤", "壊れた。"],
		[
			"last name first",
			"Roe, Dana   0:03\nWhy?\nLee, Sam   0:09\nIt broke.",
			"Lee, Sam",
			"It broke.",
		],
		[
			"last name first for one of them",
			"Roe, Dana   0:03\nWhy?\nSam Lee   0:09\nIt broke.",
			"Sam Lee",
			"It broke.",
		],
		[
			"a date and a time",
			"Dana Roe   1/12/2026 10:02 AM\nWhy?\nSam Lee   1/12/2026 10:03 AM\nIt broke.",
			"Sam Lee",
			"It broke.",
		],
		["bullets", "- Dana: Why?\n- Me: It broke.", "Me", "It broke."],
		["slanted names", "*Dana:* Why?\n*Me:* It broke.", "Me", "It broke."],
		["hard spaces", "Dana:\u00a0Why?\nMe:\u00a0It broke.", "Me", "It broke."],
		[
			"a phone number",
			"+1 555 010 0199  0:03\nWhy?\nSam Lee  0:09\nIt broke.",
			"Sam Lee",
			"It broke.",
		],
		[
			"a title and a degree",
			"Dr. Dana Roe, PhD: Why?\nSam Lee: It broke.",
			"Sam Lee",
			"It broke.",
		],
	])("reads %s", (_, text, you, answer) => {
		expect(turns(text, you)).toMatchObject([{ answer }]);
		expect(turns(text, you)[0]?.question).not.toBe("");
	});

	it("takes one name in capitals and without for the same person", () => {
		const t = readTranscript("me: One.\nDana: And?\nMe: Two.");
		expect(t.speakers).toMatchObject([{ name: "me", turns: 2 }, { turns: 1 }]);
		expect(toTurns(t, { you: "me" }).map((x) => x.answer)).toEqual([
			"One.",
			"Two.",
		]);
	});

	it("says what comes after the last answer, as that is not saved", () => {
		const t = readTranscript("Dana: Why?\nMe: It broke.\nDana: Thanks, bye.");
		expect(splitTurns(t, { you: "Me" }).after).toBe("Thanks, bye.");
	});

	it("finds nobody in plain text", () => {
		expect(readTranscript("Just a paragraph.").speakers).toEqual([]);
		expect(readTranscript("").speakers).toEqual([]);
	});
});
