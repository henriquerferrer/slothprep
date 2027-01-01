import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePrep } from "./prep";
import { parseReport } from "./reports";
import { parseActiveInterviews, parseTracker } from "./tracker";

const read = (p: string) =>
	readFileSync(
		new URL(`../../../fixtures/career-ops/${p}`, import.meta.url),
		"utf8",
	);

describe("parsePrep", () => {
	const prep = parsePrep(
		read("interview-prep/northwind-robotics-senior-platform-engineer.md"),
	);

	it("reads the header and the report number", () => {
		expect(prep).toMatchObject({
			company: "Northwind Robotics",
			role: "Senior Platform Engineer",
			reportNumber: 1,
			researched: "2026-12-10",
		});
	});

	it("reads rounds with questions and where each came from", () => {
		expect(prep.rounds).toHaveLength(3);
		expect(prep.rounds[1]).toMatchObject({
			number: 2,
			title: "Technical phone screen",
			audience: "peer-tech",
			duration: "60 min",
		});
		expect(prep.rounds[1]?.questions).toEqual([
			{
				text: "Build a small in-memory store, then extend it three times.",
				source: "Glassdoor (2026-08)",
				inferred: false,
			},
			{
				text: "How would you find a message that a queue lost?",
				source: "inferred from JD",
				inferred: true,
			},
		]);
	});

	it("reads the checklist with its reasons", () => {
		expect(prep.checklist[1]).toEqual({
			done: true,
			topic: "Time-to-live and snapshots in a key-value store",
			why: "asked in 3/6 recent reviews",
		});
	});

	it("degrades to sections for a prep file in another shape", () => {
		const p = parsePrep("# Notes on Acme\n\n## Ideas\nhello\n");
		expect(p.company).toBe("Notes on Acme");
		expect(p.sections).toEqual([{ title: "Ideas", body: "hello" }]);
	});
});

describe("parseReport", () => {
	it("finds the interview plan under either heading style", () => {
		const a = parseReport(read("reports/001-northwind-robotics-2026-12-01.md"));
		const b = parseReport(read("reports/002-halcyon-health-2026-12-03.md"));
		expect(a).toMatchObject({
			company: "Northwind Robotics",
			role: "Senior Platform Engineer",
			score: 4.4,
		});
		expect(a.plan.map((p) => p.story)).toEqual([
			"The queue that ate Tuesday",
			"Saying no to the rewrite",
		]);
		expect(b.plan[0]?.requirement).toBe("Shipping under constraints");
	});
});

describe("parseTracker", () => {
	it("reads rows", () => {
		const rows = parseTracker(read("data/applications.md"));
		expect(rows).toHaveLength(3);
		expect(rows[0]).toMatchObject({
			number: 2,
			company: "Halcyon Health",
			status: "Interview",
			reportPath: "reports/002-halcyon-health-2026-12-03.md",
		});
		expect(rows[2]?.reportPath).toBeNull();
	});

	it("finds columns by name when Via is present", () => {
		const rows = parseTracker(
			"| # | Date | Company | Via | Role | Score | Status | PDF | Report | Notes |\n|---|---|---|---|---|---|---|---|---|---|\n| 7 | 2026-01-01 | Acme | Agency | Dev | 4/5 | Offer | | | |\n",
		);
		expect(rows[0]).toMatchObject({ role: "Dev", status: "Offer" });
	});

	it("returns nothing for a file with no table", () => {
		expect(parseTracker("hello")).toEqual([]);
	});
});

describe("parseActiveInterviews", () => {
	it("reads dates when they are dates, and keeps the text otherwise", () => {
		const rows = parseActiveInterviews(read("data/active-interviews.md"));
		expect(rows[0]).toMatchObject({
			company: "Northwind Robotics",
			round: "Technical phone screen",
			at: "2099-03-04T15:00",
		});
		expect(rows.map((r) => r.open)).toEqual([true, true, false]);
		const tbd = parseActiveInterviews(
			"| Company | Role | Round | Date/Time | Status |\n|---|---|---|---|---|\n| A | B | C | next week | scheduled |\n",
		);
		const states = [
			"Cancelled",
			"completed",
			"rejected",
			"Scheduled",
			"",
			"to confirm",
		];
		const open = parseActiveInterviews(
			`| Company | Role | Round | Date/Time | Status |\n|---|---|---|---|---|\n${states.map((s) => `| A | B | C | 2099-01-01 | ${s} |`).join("\n")}\n`,
		).map((r) => r.open);
		expect(open).toEqual([false, false, false, true, true, true]);
		expect(tbd[0]).toMatchObject({ at: null, when: "next week" });
	});
});

describe("tables edited by hand", () => {
	const table = (row: string) =>
		`| Company | Role | Round | Date/Time | Status | Notes |\n|---|---|---|---|---|---|\n${row}\n`;

	it("reads an escaped pipe, and a row with its last cells missing", () => {
		expect(
			parseActiveInterviews(
				table("| A | B | C | 2099-01-01 | scheduled | bring id \\| laptop |"),
			)[0]?.notes,
		).toBe("bring id | laptop");
		expect(
			parseActiveInterviews(table("| A | B | C | 2099-01-01 |"))[0],
		).toMatchObject({ company: "A", at: "2099-01-01", status: "", open: true });
	});

	it("keeps the rest of a row that has one cell too many", () => {
		expect(
			parseActiveInterviews(
				table("| A | B | C | 2099-01-01 | scheduled | id | laptop |"),
			)[0]?.notes,
		).toBe("id | laptop");
	});

	it("reads past a row that was not closed", () => {
		const rows = parseActiveInterviews(
			table(
				"| A | B | C | 2099-01-01 | scheduled\n| D | B | C | 2099-01-02 | | |",
			),
		);
		expect(rows.map((r) => r.company)).toEqual(["A", "D"]);
	});

	it.each([
		["2099-03-04 3:00 PM", "2099-03-04T15:00"],
		["2099-03-04 12:30 am", "2099-03-04T00:30"],
		["2099-03-04, 3 p.m.", "2099-03-04T15:00"],
		["2099-03-04 at 12pm", "2099-03-04T12:00"],
		["2099-03-04 25:00", "2099-03-04"],
		["2099-03-04 3:30:00 PM", "2099-03-04T15:30"],
		["2099-03-04 at 99pm", "2099-03-04"],
		["2099-03-04 3:00-4:00 PM", "2099-03-04"],
		["2099-03-04 3:00 – 4:00 pm", "2099-03-04"],
		["2099-03-04 11:00 to 12:30 pm", "2099-03-04"],
		["2099-03-04 15:00-16:00", "2099-03-04T15:00"],
		["2099-03-04 3 pm - 4 pm", "2099-03-04T15:00"],
	])("reads %s", (cell, at) => {
		expect(
			parseActiveInterviews(table(`| A | B | C | ${cell} | | |`))[0]?.at,
		).toBe(at);
	});

	it("reads a time with a one-digit hour", () => {
		expect(
			parseActiveInterviews(table("| A | B | C | 2099-03-04 9:30 | | |"))[0]
				?.at,
		).toBe("2099-03-04T09:30");
	});
});

describe("prep files edited by hand", () => {
	const text =
		"# Interview Intel: A — B\n\n**Report:** [001]\n\nRead this first.\n\n## Process Overview\n\n- **Rounds:** 3\n\n### Round 1: Screen\n- **Duration:** 30 min\n\n## Technical notes\n\nKnow this loop:\n\n```py\n## not a heading\nfor x in y: pass\n```\n\nAfter it. <!-- hidden -->\n";

	it("keeps code blocks and the text before the first heading", () => {
		const prep = parsePrep(text);
		expect(prep.sections.map((s) => s.title)).toEqual([
			"Before the first heading",
			"Process Overview",
			"Technical notes",
		]);
		expect(prep.sections[0]?.body).toBe(
			"**Report:** [001]\n\nRead this first.",
		);
		expect(prep.sections[2]?.body).toBe(
			"Know this loop:\n\n```py\n## not a heading\nfor x in y: pass\n```\n\nAfter it.",
		);
	});

	it("keeps comments out of what is shown, but not out of code", () => {
		const prep = parsePrep(
			"# Interview Intel: A — B\n<!-- made by x -->\n\n```sh\n# start it\n```\n\n## Todo\n<!-- fill\nin later -->\n\n## Call\nAsk. <!-- salary --> Stop.\n\n```html\n<!-- kept -->\n```\n",
		);
		expect(prep.sections.map((s) => s.body)).toEqual([
			"```sh\n# start it\n```",
			"",
			"Ask.  Stop.\n\n```html\n<!-- kept -->\n```",
		]);
	});

	it("keeps what the process section says outside its fields", () => {
		const prep = parsePrep(
			"# Interview Intel: A — B\n\n## Process Overview\n- **Rounds:** 3\n\nAsk for the panel names.\n\n### Round 1: Screen\n- **Duration:** 30 min\n",
		);
		expect(prep.process).toEqual({ Rounds: "3" });
		expect(prep.processNotes).toBe("Ask for the panel names.");
	});

	it("keeps the text above a report's first heading", () => {
		const report = parseReport(
			"# Evaluation: A — B\n\n**Score:** 4/5\n\nApply before Friday.\n\n## A) Role\nx\n",
		);
		expect(report.sections[0]?.body).toContain("Apply before Friday.");
	});

	it("does not read a round's details as the process", () => {
		expect(parsePrep(text).process).toEqual({ Rounds: "3" });
	});
});
