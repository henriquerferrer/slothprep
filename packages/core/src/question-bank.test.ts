import { describe, expect, it } from "vitest";
import {
	answeredSince,
	type BankStatus,
	bankOf,
	type Finding,
	findingsOf,
	parseQuestionBank,
	updateQuestionBank,
} from "./question-bank";
import type { Session } from "./sessions";

const BANK = `# Question Bank

Legend: 🔴 gap, 🟡 partly, ✅ solid

<!-- - 🔴 An example? -->

- 🔴 How do you know that no parcel update got lost? — skipped the counting step
- **Why this team?**

## Northwind Robotics

* 🟡 **Why Northwind?** - good reason, slow start
  - say it in one sentence
- [ ] What is at-least-once delivery
1. ✅ What is your notice period?

## Halcyon Health, screen

| Status | Question | Notes |
|---|---|---|
| 🔴 | Tell me about a pilot that failed. | no numbers |
| 🟡 | How do you plan? | |
`;

describe("parseQuestionBank", () => {
	it("reads what people write: lists, tables, headings, bold", () => {
		expect(
			parseQuestionBank(BANK).map(({ heading, status, question, note }) => [
				heading,
				status,
				question,
				note,
			]),
		).toEqual([
			[
				"",
				"gap",
				"How do you know that no parcel update got lost?",
				"skipped the counting step",
			],
			["", null, "Why this team?", ""],
			[
				"Northwind Robotics",
				"partly",
				"Why Northwind?",
				"good reason, slow start",
			],
			["Northwind Robotics", "good", "What is your notice period?", ""],
			[
				"Halcyon Health, screen",
				"gap",
				"Tell me about a pilot that failed.",
				"no numbers",
			],
			["Halcyon Health, screen", "partly", "How do you plan?", ""],
		]);
	});

	it("keeps a dash that is part of the question", () => {
		expect(
			parseQuestionBank("- 🔴 Your CV says 2019 – 2021. What changed? — vague"),
		).toMatchObject([
			{ question: "Your CV says 2019 – 2021. What changed?", note: "vague" },
		]);
	});

	it("gives the questions of one company, by its whole or its first name", () => {
		const of = (company: string) =>
			bankOf(parseQuestionBank(BANK), company).map((q) => q.question);
		expect(of("Northwind Robotics")).toHaveLength(2);
		expect(of("Halcyon Health")).toHaveLength(2);
		expect(of("North")).toEqual([]);
		expect(of("practice")).toEqual([]);
	});
});

describe("what people write", () => {
	const read = (text: string) =>
		parseQuestionBank(text).map(({ heading, status, question, note }) => [
			heading,
			status,
			question,
			note,
		]);
	it.each([
		[
			"a number before the question in a table",
			"| # | What was asked? | How? |\n|---|---|---|\n| 1 | 🔴 | What would you drop? | all |",
			["", "gap", "What would you drop?", "all"],
		],
		[
			"a question over two lines",
			"- 🔴 Tell me about a time you had to\n  say no to a customer. — vague\n\nText.",
			[
				"",
				"gap",
				"Tell me about a time you had to say no to a customer.",
				"vague",
			],
		],
		[
			"a note on the next line",
			"- 🔴 Why this team?\n  Skipped the reason.",
			["", "gap", "Why this team?", "Skipped the reason."],
		],
		[
			"a note after a hyphen",
			"- 🔴 Describe a hard project you led - no numbers",
			["", "gap", "Describe a hard project you led", "no numbers"],
		],
		[
			"a note in brackets, and one right after the question",
			"- 🟡 **Why Lumen now?** (too slow)",
			["", "partly", "Why Lumen now?", "too slow"],
		],
		[
			"a dash inside the question",
			"- 🔴 You left Acme Inc. — why?",
			["", "gap", "You left Acme Inc. — why?", ""],
		],
		[
			"career-ops' own example",
			"- **Q:** Explain backward design. Status: 🔴 Gap",
			["", "gap", "Explain backward design.", ""],
		],
		[
			"a heading with a mark",
			"## Northwind\n\n## 🔴 Halcyon Health\n\n- 🔴 Why did it fail?",
			["Halcyon Health", "gap", "Why did it fail?", ""],
		],
		[
			"a question as a heading, which the next one does not stand under",
			"## Lumen\n\n### 🔴 Why us?\n\nText.",
			["Lumen", "gap", "Why us?", ""],
		],
		[
			"underlined and bold headings, after a byte order mark",
			"\uFEFFLumen\n=====\n\n**Screen**\n\n- 🔴 Why us?",
			["Lumen, Screen", "gap", "Why us?", ""],
		],
		[
			"no example in a comment or code",
			"```\n- 🔴 Not this?\n```\n<!--\n- 🔴 Nor this?\n-->\n- <!-- was 🔴 --> 🟡 But this?",
			["", "partly", "But this?", ""],
		],
	])("reads %s", (_, text, expected) => {
		expect(read(text)).toEqual([expected]);
	});
});

describe("updateQuestionBank", () => {
	const lost = "How do you know that no parcel update got lost?";
	const say = (question: string, status: BankStatus, note = "") => [
		{ question, status, note },
	];
	const practice = (company: string | null = null) => ({ company, add: false });
	const real = (company: string) => ({ company, add: true });

	it("changes the mark and nothing else", () => {
		expect(updateQuestionBank(BANK, say(lost, "good", "x"), practice())).toBe(
			BANK.replace("- 🔴 How do", "- ✅ How do"),
		);
	});

	it("finds it in a table, and where there is no mark yet", () => {
		const next = updateQuestionBank(
			BANK,
			[
				...say("how do you plan", "gap"),
				...say("Why this team?", "partly", "no reason"),
			],
			practice(),
		);
		expect(next).toBe(
			BANK.replace("| 🟡 | How do", "| 🔴 | How do").replace(
				"- **Why this",
				"- 🟡 **Why this",
			),
		);
	});

	it("finds the question in all that the interviewer said", () => {
		expect(
			updateQuestionBank(
				BANK,
				say(`Thanks, clear. ${lost} Take your time.`, "good"),
				practice(),
			),
		).toContain("- ✅ How do you know");
	});

	it.each([
		["nothing in it was asked", BANK, "Something else entirely?"],
		["a table has no mark", "| Question |\n|---|\n| Why us? |", "Why us?"],
		["the mark is not one of ours", "- ❌ Why us?", "Why us?"],
		["there are two marks", "- 🔴 → 🟡 Why us?", "Why us?"],
		["a comment is on the line", "- <!-- was 🔴 --> 🟡 Why us?", "Why us?"],
		["it is an example", "```\n- 🔴 Why us?\n```\n", "Why us?"],
		["it is twice there", "- 🔴 Why us?\n- 🔴 Why us?\n", "Why us?"],
		["the mark is right already", "- ✅ Why us?  \n  Text", "Why us?"],
	])("leaves the file as it is when %s", (_, text, question) => {
		expect(updateQuestionBank(text, say(question, "good"), practice())).toBe(
			text,
		);
	});

	it("keeps the word next to a mark true", () => {
		const line = "- **Q:** Explain backward design. Status: 🔴 Gap";
		expect(
			updateQuestionBank(
				line,
				say("Explain backward design.", "good"),
				practice(),
			),
		).toBe("- **Q:** Explain backward design. Status: ✅ Solid");
	});

	it("marks a question at the company that asked it", () => {
		const two =
			"- 🔴 Any weakness?\n\n## Northwind\n\n- ✅ Tell me about yourself. — short\n\n## Halcyon\n\n- 🔴 Tell me about yourself. — rambled\n";
		const q = "Tell me about yourself.";
		expect(updateQuestionBank(two, say(q, "partly"), practice("Halcyon"))).toBe(
			two.replace("- 🔴 Tell", "- 🟡 Tell"),
		);
		// Which of the two was practised, nobody knows.
		expect(updateQuestionBank(two, say(q, "partly"), practice())).toBe(two);
		expect(updateQuestionBank(two, say(q, "gap"), practice("Lumen"))).toBe(two);
		// A question under no company is for all of them.
		expect(
			updateQuestionBank(two, say("Any weakness?", "good"), practice("Lumen")),
		).toContain("- ✅ Any weakness?");
		const asked = updateQuestionBank(two, say(q, "gap"), real("Lumen"));
		expect(asked).toBe(`${two}\n## Lumen\n\n- 🔴 Tell me about yourself.\n`);
	});

	it("does not let an older interview undo a newer answer", () => {
		const old = [{ ...say(lost, "partly")[0], outdated: true }] as Finding[];
		expect(updateQuestionBank(BANK, old, practice())).toBe(BANK);
	});

	it("adds what a real interview asked, under its company", () => {
		const asked = [
			...say("What would you drop?", "gap", "no answer"),
			...say("Why Northwind?", "good"),
		];
		const next = updateQuestionBank(BANK, asked, real("Northwind Robotics"));
		expect(next).toContain(
			"1. ✅ What is your notice period?\n- 🔴 What would you drop? — no answer\n\n## Halcyon",
		);
		expect(next.match(/Why Northwind/g)).toHaveLength(1);
		expect(updateQuestionBank(next, asked, real("Northwind Robotics"))).toBe(
			next,
		);
		expect(
			updateQuestionBank(
				"Lumen\n=====\n\nText.\n",
				say("Why us?", "gap"),
				real("Lumen"),
			),
		).toBe("Lumen\n=====\n\nText.\n\n- 🔴 Why us?\n");
	});

	it("starts a bank, or a part of one, when there is none", () => {
		const asked = say("Why us?", "partly");
		expect(updateQuestionBank("", asked, real("Lumen Parcel"))).toBe(
			"# Question Bank\n\n## Lumen Parcel\n\n- 🟡 Why us?\n",
		);
		expect(
			updateQuestionBank("# Question Bank\n\n- 🔴 A?", asked, real("Lumen")),
		).toBe("# Question Bank\n\n- 🔴 A?\n\n## Lumen\n\n- 🟡 Why us?\n");
	});

	it("keeps the line endings of the file", () => {
		const crlf = "# Bank\r\n\r\n## Lumen\r\n\r\n- 🔴 Why us?";
		expect(updateQuestionBank(crlf, say("Why us?", "good"), practice())).toBe(
			crlf.replace("🔴", "✅"),
		);
		expect(
			updateQuestionBank(crlf, say("Why Lumen?", "gap"), real("Lumen")),
		).toBe(`${crlf}\r\n- 🔴 Why Lumen?`);
		expect(
			updateQuestionBank(crlf, say("Why Halcyon?", "gap"), real("Halcyon")),
		).toBe(`${crlf}\r\n\r\n## Halcyon\r\n\r\n- 🔴 Why Halcyon?\r\n`);
	});

	it.each([
		["Hi Sam, great to meet you. Can you hear me all right?", null],
		["Okay, that makes sense, thank you very much.", null],
		["And then?", null],
		["Why not?", null],
		["And how long did that take you?", null],
		["Do you have any questions for me?", null],
		["A word. ".repeat(80), null],
		["Why robots?", "Why robots?"],
		[
			"Perfect. So I run the platform group, twelve people. Why did you leave your last job?",
			"Why did you leave your last job?",
		],
		[
			"Okay. So, tell me about a conflict with a colleague. What did you do?",
			"Tell me about a conflict with a colleague.",
		],
	])("keeps of %s only the question", (said, kept) => {
		const next = updateQuestionBank("# B\n", say(said, "good"), real("Lumen"));
		expect(next).toBe(
			kept === null ? "# B\n" : `# B\n\n## Lumen\n\n- ✅ ${kept}\n`,
		);
	});

	it("keeps interviews without a company together", () => {
		const first = updateQuestionBank(
			"",
			say("Why this?", "gap"),
			real("practice"),
		);
		expect(
			updateQuestionBank(first, say("Why those?", "gap"), real("practice")),
		).toBe(`${first}- 🔴 Why those?\n`);
	});

	it("cannot be made to write a heading or a comment", () => {
		const next = updateQuestionBank(
			"",
			say("Why this\n\n## Other one <!-- x?", "gap", "a\n- b"),
			real("Lumen\n# X"),
		);
		expect(next).toBe(
			"# Question Bank\n\n## Lumen # X\n\n- 🔴 Why this ## Other one <! -- x? — a - b\n",
		);
	});
});

describe("answeredSince", () => {
	const at = (date: string, company: string, question: string) =>
		({
			date,
			company,
			turns: [{ question, competencies: [], answer: "a" }],
		}) as unknown as Session;
	const then = at("2026-12-01", "Lumen", "Why us?");
	it.each([
		["a later one", at("2026-12-02", "Lumen", "Thanks. Why us?"), true],
		["later practice", at("2026-12-02", "practice", "Why us?"), true],
		["an earlier one", at("2026-11-30", "Lumen", "Why us?"), false],
		["itself", then, false],
		["another company", at("2026-12-02", "Halcyon", "Why us?"), false],
		["another question", at("2026-12-02", "Lumen", "Why now?"), false],
	])("looks at %s", (_, other, expected) => {
		expect(answeredSince(then, [other], "Why us?")).toBe(expected);
	});
	it("knows a question that was asked in other words", () => {
		const later = {
			...at("2026-12-02", "Lumen", "What brings you here?"),
			planned: ["Why us?"],
		};
		expect(answeredSince(then, [later], "Why us?")).toBe(true);
	});
});

describe("findingsOf", () => {
	it("marks the question that was planned, whatever words it was asked in", () => {
		const turns = [
			{ question: "Say a queue drops a message. How do you find it?" },
			{ question: "And how long would that take you?" },
		];
		const answers = [
			{ status: "solid", gap: null },
			{ status: "thin", gap: "no estimate" },
		] as const;
		const lost = "How do you know that no parcel update got lost?";
		expect(
			findingsOf({ turns, planned: [lost, null] }, answers, []).map(
				(f) => f.question,
			),
		).toEqual([lost, turns[1]?.question]);
		// The file was edited since, so nobody knows which is which.
		expect(
			findingsOf({ turns, planned: [lost] }, answers, [])[0]?.question,
		).toBe(turns[0]?.question);
	});

	it("turns judged answers into marks", () => {
		const turns = [
			{ question: "Why do you want this job?" },
			{ question: "And then?" },
			{ question: "How do you plan a release?" },
			{ question: "What would you do first here?" },
			{ question: "Which part was hardest for you?" },
		];
		const answers = (["strong", "missed", "thin", "missed", null] as const).map(
			(status, i) => ({
				status,
				gap: i === 2 ? "You led ten people." : `gap ${i}`,
			}),
		);
		expect(findingsOf({ turns }, answers, ["led ten people"])).toEqual([
			{ question: "Why do you want this job?", status: "good", note: "" },
			{ question: "And then?", status: "gap", note: "gap 1" },
			// It repeats a claim that was taken back.
			{ question: "How do you plan a release?", status: "partly", note: "" },
			{
				question: "What would you do first here?",
				status: "gap",
				note: "gap 3",
			},
		]);
	});
});
