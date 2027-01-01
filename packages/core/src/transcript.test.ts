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

	it("finds nobody in plain text", () => {
		expect(readTranscript("Just a paragraph.").speakers).toEqual([]);
		expect(readTranscript("").speakers).toEqual([]);
	});
});
