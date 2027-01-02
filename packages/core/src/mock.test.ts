import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ClaudeError } from "./claude";
import { type MockSetup, openMocks, parseReply, toSession } from "./mock";
import { parseSession, serializeSession } from "./sessions";

const setup: MockSetup = {
	company: "Northwind Robotics",
	role: "Senior Platform Engineer",
	round: "behavioral",
	interviewer: "Engineering manager",
	style: "neutral",
	questions: 2,
	minutes: 30,
	focus: [],
};

let now: Date;
let dir: string;
let sent: string[];
let opened: number;
let replies: (string | Error)[];
const mocks = () =>
	openMocks(dir, {
		clock: () => now,
		chat: () => {
			opened++;
			let open = true;
			return {
				get open() {
					return open;
				},
				close: () => {
					open = false;
				},
				send: async (text, onText) => {
					sent.push(text);
					const r = replies.shift();
					if (r === undefined) throw new Error("no reply left");
					if (r instanceof Error) {
						open = false;
						throw r;
					}
					for (const part of r.match(/[\s\S]{1,5}/g) ?? []) onText?.(part);
					return r;
				},
			};
		},
	});
beforeEach(() => {
	now = new Date("2027-01-01T10:00:00Z");
	dir = mkdtempSync(join(tmpdir(), "slothprep-mock-"));
	sent = [];
	opened = 0;
	replies = [];
});
const Q = (q: string, tag = "ownership") => `[question: ${tag}]\n${q}`;

describe("parseReply", () => {
	it("reads the kind, the competency and the words", () => {
		expect(parseReply(Q("Why?", "conflict"))).toEqual({
			kind: "question",
			competency: "conflict",
			text: "Why?",
		});
		expect(parseReply("[follow-up]\n\nAnd then?")).toEqual({
			kind: "follow-up",
			competency: null,
			text: "And then?",
		});
		expect(parseReply("[close] Bye.")).toMatchObject({
			kind: "close",
			text: "Bye.",
		});
	});

	it("takes a reply without a tag as a question, and drops unknown tags", () => {
		expect(parseReply("Why?")).toMatchObject({
			kind: "question",
			text: "Why?",
		});
		expect(parseReply(Q("Why?", "juggling"))).toMatchObject({
			kind: "question",
			competency: null,
		});
	});
});

describe("mock", () => {
	it("asks one question at a time and ends after the planned number", async () => {
		const m = mocks();
		const { id } = m.start(setup, "BRIEFING");
		replies = [
			Q("One?"),
			"[follow-up]\nWhy?",
			Q("Two?", "conflict"),
			"[close]\nThanks.",
		];
		const heard: string[] = [];
		await m.next(id, (t) => heard.push(t));
		expect(heard.join("")).toBe("One?");
		m.answer(id, "Answer one.", 61);
		await m.next(id);
		m.answer(id, "Answer why.", 20);
		await m.next(id);
		m.answer(id, "Answer two.", 130);
		const done = await m.next(id);
		expect(done.turns.map((t) => [t.kind, t.question, t.seconds])).toEqual([
			["question", "One?", 61],
			["follow-up", "Why?", 20],
			["question", "Two?", 130],
		]);
		expect(done.finishedAt).toBe("2027-01-01T10:00:00.000Z");
		expect(done.closing).toBe("Thanks.");
		expect(opened).toBe(1);
		expect(sent[0]).toContain("BRIEFING");
		expect(sent[1]).toContain("Answer one.");
		expect(sent[1]).not.toContain("BRIEFING");
	});

	it("does not ask twice while a question waits for its answer", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?")];
		await m.next(id);
		expect((await m.next(id)).turns).toHaveLength(1);
		expect(() => m.answer(id, "  ", 1)).toThrow(/empty/);
		m.answer(id, "a", 1);
		expect(() => m.answer(id, "b", 1)).toThrow(/no open question/);
	});

	it("counts the time spent answering, not the days in between", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?"), Q("Two?")];
		await m.next(id);
		// The page was left open over night.
		m.answer(id, "x", 40_000);
		now = new Date("2027-01-02T10:00:00Z");
		expect((await m.next(id)).turns).toHaveLength(2);
	});

	it("does not let a night away use up a short interview", async () => {
		const m = mocks();
		const { id } = m.start({ ...setup, minutes: 5 }, "B");
		replies = [Q("One?"), Q("Two?")];
		await m.next(id);
		m.answer(id, "We moved to a queue that confirms.", 43_200);
		await m.next(id);
		expect(sent[1]).not.toMatch(/must close/);
	});

	it("takes an answer only for the question it was given to", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?"), "[follow-up]\nWhy?"];
		await m.next(id);
		m.answer(id, "First tab.", 5, 0);
		// The reply got lost, so the page sends the same thing again.
		expect(m.answer(id, "First tab.", 9, 0).turns[0]?.seconds).toBe(5);
		await m.next(id);
		expect(() => m.answer(id, "Second tab.", 5, 0)).toThrow(
			/already has an answer/,
		);
		expect(m.get(id)?.turns[1]?.answer).toBeNull();
	});

	it("does not ask more questions than planned, whatever Claude calls them", async () => {
		const m = mocks();
		const { id } = m.start({ ...setup, questions: 1 }, "B");
		replies = [Q("One?"), Q("Two?"), Q("Three?"), Q("Four?")];
		for (let i = 0; i < 3; i++) {
			await m.next(id);
			m.answer(id, "x", 1);
		}
		const done = await m.next(id);
		expect(done.turns.map((t) => t.kind)).toEqual([
			"question",
			"follow-up",
			"follow-up",
		]);
		expect(done.finishedAt).not.toBeNull();
	});

	it("gives a page that was reloaded mid-question the same question", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?")];
		let heard = "";
		const [a, b] = await Promise.all([
			m.next(id),
			m.next(id, (part) => {
				heard += part;
			}),
		]);
		expect(b).toEqual(a);
		expect(a.turns).toHaveLength(1);
		expect(sent).toHaveLength(1);
		expect(heard).toBe("One?");
	});

	it("moves on after two follow-ups and closes when time is up", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [
			Q("One?"),
			"[follow-up]\na?",
			"[follow-up]\nb?",
			Q("Two?"),
			"[question]\nThree?",
		];
		const long = "word ".repeat(200);
		for (let i = 0; i < 3; i++) {
			await m.next(id);
			m.answer(id, long, 500);
		}
		await m.next(id);
		expect(sent[2]).toContain("may ask a follow-up");
		expect(sent[3]).not.toContain("may ask a follow-up");
		m.answer(id, long, 500);
		const done = await m.next(id);
		expect(sent[4]).toMatch(/must close/);
		// The interviewer asked anyway; the interview still ends.
		expect(done.turns).toHaveLength(4);
		expect(done.finishedAt).not.toBeNull();
	});

	it("keeps the answer when Claude fails, and picks up the talk again", async () => {
		const m = mocks();
		const { id } = m.start(setup, "BRIEFING");
		replies = [Q("One?"), new ClaudeError("failed"), "[follow-up]\nWhy?"];
		await m.next(id);
		m.answer(id, "My answer.", 30);
		await expect(m.next(id)).rejects.toBeInstanceOf(ClaudeError);
		expect(m.get(id)?.turns[0]?.answer).toBe("My answer.");
		expect((await m.next(id)).turns).toHaveLength(2);
		expect(opened).toBe(2);
		for (const part of ["BRIEFING", "One?", "My answer."]) {
			expect(sent[2]).toContain(part);
		}
	});

	it("continues after a restart of the server", async () => {
		const first = mocks();
		const { id } = first.start(setup, "BRIEFING");
		replies = [Q("One?"), Q("Two?")];
		await first.next(id);
		first.answer(id, "My answer.", 30);
		const second = mocks();
		expect((await second.next(id)).turns).toHaveLength(2);
		expect(sent[1]).toContain("My answer.");
	});

	it("skips a damaged record and refuses ids that are paths", () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		writeFileSync(
			join(dir, "mocks", readdirSync(join(dir, "mocks"))[0] ?? ""),
			"{",
		);
		expect(m.get(id)).toBeNull();
		expect(m.list()).toEqual([]);
		expect(m.get("../../etc")).toBeNull();
	});
});

describe("the end and the plan", () => {
	it("takes no answer after the interview has ended, and says why", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?")];
		await m.next(id);
		m.finish(id);
		expect(() => m.answer(id, "Too late.", 5, 0)).toThrow(
			/ended.*Copy it.*reload/s,
		);
		expect(m.get(id)?.turns[0]?.answer).toBeNull();
	});

	it("asks every question it was told to ask", () => {
		const focus = ["a?", "b?", "c?", "d?"];
		const mock = mocks().start({ ...setup, questions: 2, focus }, "B");
		expect(mock.setup.questions).toBe(4);
	});
});

describe("toSession", () => {
	it("says how many questions were answered, without the follow-ups", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?"), "[follow-up]\nWhy?", Q("Two?")];
		await m.next(id);
		m.answer(id, "Answer one.", 10);
		await m.next(id);
		m.answer(id, "Answer why.", 10);
		await m.next(id);
		const back = parseSession(serializeSession(toSession(m.finish(id))));
		expect(back.questions).toBe(1);
		expect(back.turns).toHaveLength(2);
	});

	it("says how the answers were given", async () => {
		const m = mocks();
		const given = async (...spoken: boolean[]) => {
			const { id } = m.start({ ...setup, questions: 3 }, "B", "spoken");
			for (const s of spoken) {
				replies = [Q("One?")];
				await m.next(id);
				m.answer(id, "My answer.", 30, undefined, s);
			}
			return toSession(m.finish(id)).delivery;
		};
		expect(await given(true, true)).toBe("spoken");
		// The microphone failed half way and the rest was typed.
		expect(await given(true, false)).toBe("mixed");
		expect(await given(false)).toBe("typed");
	});

	it("remembers which planned question each one was", async () => {
		const m = mocks();
		const { id } = m.start(
			{ ...setup, questions: 2, focus: ["Why us?", "Why now?"] },
			"B",
		);
		replies = [
			Q("So, what brings you to us?"),
			"[follow-up]\nWhy is that?",
			Q("Something else?"),
		];
		for (let i = 0; i < 3; i++) {
			await m.next(id);
			m.answer(id, "My answer.", 10);
		}
		const back = parseSession(serializeSession(toSession(m.finish(id))));
		expect(back.planned).toEqual(["Why us?", null, "Why now?"]);
	});

	it("writes what was said in the format core reads", async () => {
		const m = mocks();
		const { id } = m.start(setup, "B");
		replies = [Q("One?", "conflict"), Q("Two?")];
		await m.next(id);
		m.answer(id, "First line.\n## Q9 not a heading\nlast", 95);
		await m.next(id);
		const session = toSession(m.finish(id));
		const back = parseSession(serializeSession(session));
		expect(back).toMatchObject({
			company: "Northwind Robotics",
			round: "behavioral",
			source: "mock",
			interviewer_role: "Engineering manager",
			delivery: "typed",
			answer_seconds: [95],
		});
		// A question that was never answered is not part of the session.
		expect(back.turns).toEqual([
			{
				question: "One?",
				competencies: ["conflict"],
				answer: "First line.\n## Q9 not a heading\nlast",
			},
		]);
	});
});
