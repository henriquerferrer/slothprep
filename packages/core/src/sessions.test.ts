import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseSession, serializeSession, sessionFileName } from "./sessions";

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

	it("keeps later sections out of the last answer", () => {
		const s = parseSession(
			file(
				"",
				"## Q1\n**Interviewer:** q\n**Candidate:** a\n\n## Debrief\nI was too slow.\n",
			),
		);
		expect(s.turns[0]?.answer).toBe("a");
		expect(s.notes).toBe("## Debrief\nI was too slow.");
		expect(parseSession(serializeSession(s))).toEqual(s);
	});

	it("keeps code with a heading in it inside the answer", () => {
		const answer = "like so:\n```sh\n## install first\nnpm i\n```\nand run it.";
		const body = `## Q1\n**Interviewer:** q\n**Candidate:** ${answer}\n`;
		expect(parseSession(file("", body)).turns[0]?.answer).toBe(answer);
		// An open fence must not swallow the questions after it.
		const open = parseSession(
			file(
				"",
				`${body}\`\`\`\n\n## Q2\n**Interviewer:** r\n**Candidate:** b\n\n## Debrief\nok\n`,
			),
		);
		expect(open.turns.map((t) => t.question)).toEqual(["q", "r"]);
		expect(open.notes).toContain("## Debrief");
	});

	it("returns an answer with headings and markers exactly as it was", () => {
		const answer =
			"one\n## Q2\n## Summary\n**Interviewer:** x\n\\## Q3\n<!-- competency: y -->";
		const s = parseSession(
			file("", "## Q1\n**Interviewer:** q\n**Candidate:** a\n"),
		);
		const back = parseSession(
			serializeSession({
				...s,
				turns: [{ question: "q", competencies: [], answer }],
			}),
		);
		expect(back.turns).toEqual([{ question: "q", competencies: [], answer }]);
	});

	it("keeps an answer that contains format markers inside one answer", () => {
		const s = {
			company: "a: b # c",
			role: "r",
			round: "behavioral" as const,
			date: "2027-01-01",
			source: "mock" as const,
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

	it("keeps text that contains unusual line breaks", () => {
		const s = {
			company: "a",
			role: "r",
			round: "final" as const,
			date: "2027-01-01",
			source: "mock" as const,
			turns: [
				{ question: "a\u2029b", competencies: [], answer: "x\u2028y\rz" },
			],
		};
		expect(parseSession(serializeSession(s)).turns[0]).toMatchObject({
			question: "a\nb",
			answer: "x\ny\nz",
		});
	});

	const file = (front: string, body: string) =>
		`---\ncompany: a\nround: final\ndate: 2027-01-01\n${front}---\n\n${body}`;

	it("keeps notes written outside a question", () => {
		const s = parseSession(
			file(
				"",
				"Went well.\n\n## Q1\nlate start\n**Interviewer:** q\n**Candidate:** a\n",
			),
		);
		expect(s.notes).toBe("Went well.\n\nlate start");
		expect(parseSession(serializeSession(s)).notes).toBe(s.notes);
	});

	it("reads question headings that carry a title", () => {
		const s = parseSession(
			file(
				"",
				"## Q1\n**Interviewer:** q\n**Candidate:** a\n\n## Q2: Conflict\n**Interviewer:** q2\n**Candidate:** a2\n",
			),
		);
		expect(s.turns.map((t) => t.answer)).toEqual(["a", "a2"]);
	});

	it("keeps front matter keys that share a name with its own fields", () => {
		const s = parseSession(
			file("notes: offer by Friday\nturns: 3\n", "Went well.\n"),
		);
		expect(s.notes).toBe("offer by Friday\n\nturns: 3\n\nWent well.");
	});

	it("uses the heading as the question when there is no other", () => {
		const s = parseSession(
			file(
				"",
				"## Q1: Tell me about a conflict\n**Candidate:** a\n\n## Q2 - Scale\n**Interviewer:** q2\n**Candidate:** b\n",
			),
		);
		expect(s.turns.map((t) => t.question)).toEqual([
			"Tell me about a conflict",
			"q2",
		]);
		expect(s.notes).toBe("Scale");
	});

	it("reads follow-ups under one heading as their own turns", () => {
		const s = parseSession(
			file(
				"",
				"## Q1\n**Interviewer:** q\n<!-- competency: conflict -->\n**Candidate:** a\n**Interviewer:** why?\n**Candidate:** because\n",
			),
		);
		expect(s.turns).toEqual([
			{ question: "q", competencies: ["conflict"], answer: "a" },
			{ question: "why?", competencies: [], answer: "because" },
		]);
	});

	it("accepts blank optional fields", () => {
		const s = parseSession(file("role:\ninterviewer_role:\n", ""));
		expect(s.role).toBe("");
		expect(s.interviewer_role).toBeUndefined();
	});

	it("does not let the YAML parser print the file", () => {
		const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
		parseSession(file("notes_extra: !SecretCo offer\n", ""));
		expect(warn).not.toHaveBeenCalled();
		warn.mockRestore();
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
