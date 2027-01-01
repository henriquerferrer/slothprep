import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	parseSession,
	type Session,
	serializeSession,
	sessionFileName,
} from "./sessions";

const DIR = new URL(
	"../../../fixtures/career-ops/interview-prep/sessions/",
	import.meta.url,
);

describe("sessions", () => {
	it("reads front matter, competencies and multi-paragraph answers", () => {
		const s = parseSession(
			readFileSync(
				new URL(
					"northwind-robotics-senior-platform-engineer-screen-2026-12-14.md",
					DIR,
				),
				"utf8",
			),
		);
		expect(s).toMatchObject({
			company: "Northwind Robotics",
			round: "screen",
			date: "2026-12-14",
			source: "debrief",
		});
		expect(s.turns).toHaveLength(2);
		expect(s.turns[0]).toMatchObject({
			question: "Why Northwind?",
			competencies: ["motivation"],
		});
		expect(s.turns[0]?.answer).toContain("\n\nI want to work on it");
	});

	it("survives parse then serialize for every fixture", () => {
		for (const f of readdirSync(DIR).filter((f) => f.endsWith(".md"))) {
			const text = readFileSync(new URL(f, DIR), "utf8");
			expect(serializeSession(parseSession(text))).toBe(text);
		}
	});

	it("keeps an answer that contains format markers inside one answer", () => {
		const s: Session = {
			company: "a: b # c",
			role: "r",
			round: "behavioral",
			date: "2027-01-01",
			source: "mock",
			turns: [
				{
					question: "q",
					competencies: [],
					answer: "one\n## Q2\n**Interviewer:** fake\n**Candidate:** fake\n---",
				},
			],
		};
		const back = parseSession(serializeSession(s));
		expect(back.turns).toHaveLength(1);
		expect(back.company).toBe("a: b # c");
		expect(back.turns[0]?.answer).toContain("fake");
	});

	it("rejects a file without valid front matter, without quoting it", () => {
		const secret = "---\ncompany: SecretCo\nround: lunch\n---\n";
		expect(() => parseSession(secret)).toThrow();
		try {
			parseSession(secret);
		} catch (e) {
			expect(String(e)).not.toContain("SecretCo");
		}
	});

	it("names files the way career-ops does", () => {
		expect(
			sessionFileName({
				company: "Tern & Vale",
				role: "Sr. Backend Engineer",
				round: "onsite",
				date: "2027-01-02",
			}),
		).toBe("tern-vale-sr-backend-engineer-onsite-2027-01-02.md");
	});
});
