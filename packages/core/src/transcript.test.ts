import { describe, expect, it } from "vitest";
import { readTranscript, toTurns } from "./transcript";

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
		const t = readTranscript(text, { not: ["Latency"] });
		expect(toTurns(t, { you: "Sam" })[0]?.answer).toBe(
			"Two things.\nLatency: fine.",
		);
	});

	it("finds nobody in plain text", () => {
		expect(readTranscript("Just a paragraph.").speakers).toEqual([]);
		expect(readTranscript("").speakers).toEqual([]);
	});
});
