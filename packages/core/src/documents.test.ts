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
