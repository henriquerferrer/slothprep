import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	designSession,
	openDesigns,
	reviewPrompt,
	reviewStep,
	STEPS,
	type StepReview,
} from "./design";
import { PROBLEMS } from "./design-steps";
import { emptyProgress } from "./schedule";
import {
	countScores,
	designOf,
	gradePrompt,
	gradeSession,
	isPartial,
	type Score,
	scoreOf,
} from "./score";
import { parseSession, serializeSession } from "./sessions";

const STUB = fileURLToPath(
	new URL("../test-support/stub-claude.mjs", import.meta.url),
);
const review: StepReview = { open: ["Numbers"], question: "How many?" };
const problem = { title: "Webhook delivery", text: "Design it." };

function room(now = { at: new Date("2026-12-01T10:00:00Z") }) {
	const asked: unknown[] = [];
	const designs = openDesigns(mkdtempSync(join(tmpdir(), "sloth-design-")), {
		clock: () => now.at,
		review: async (d, step) => {
			asked.push([step, d.steps[step]?.text]);
			return review;
		},
	});
	const { id } = designs.start({ problem, company: "", role: "" });
	/** Time in which the page is closed. */
	const away = (seconds: number) => {
		now.at = new Date(now.at.getTime() + seconds * 1000);
	};
	/** Time in which it is open: it then says so every 20 seconds. */
	const wait = (seconds: number) => {
		for (let left = seconds; left > 0; left -= 20) {
			away(Math.min(20, left));
			designs.beat(id);
		}
	};
	return { designs, id, wait, away, asked };
}

describe("the steps", () => {
	it("take 45 minutes together, and only one asks for a diagram", () => {
		expect(STEPS.map((s) => s.id)).toEqual([
			"requirements",
			"entities",
			"api",
			"high-level",
			"deep-dives",
		]);
		expect(STEPS.reduce((n, s) => n + s.minutes, 0)).toBe(45);
		expect(STEPS.filter((s) => s.diagram).map((s) => s.id)).toEqual([
			"high-level",
		]);
	});

	it("have problems to choose from, each once", () => {
		expect(PROBLEMS.length).toBeGreaterThanOrEqual(8);
		expect(new Set(PROBLEMS.map((p) => p.id)).size).toBe(PROBLEMS.length);
	});
});

describe("openDesigns", () => {
	it("opens a step only after the one before it is reviewed", async () => {
		const { designs, id } = room();
		expect(() => designs.goOn(id, 0, "")).toThrow("not been reviewed");
		await expect(designs.submit(id, 1, "x", "")).rejects.toThrow("not open");
		await expect(designs.submit(id, 0, " ", "")).rejects.toThrow("empty");
		const reviewed = await designs.submit(id, 0, "It delivers.", "");
		expect(reviewed.steps[0]?.review).toEqual(review);
		expect(reviewed.current).toBe(0);
		expect(designs.goOn(id, 0, "A million.").current).toBe(1);
		// Sent twice, it goes on once.
		expect(designs.goOn(id, 0, "A million.").current).toBe(1);
	});

	it("measures the time of each step without the time a review takes", async () => {
		const { designs, id, wait } = room();
		wait(100);
		const first = designs.submit(id, 0, "One", "");
		wait(40);
		await first;
		wait(20);
		designs.change(id, 0, "");
		wait(30);
		await designs.submit(id, 0, "Two", "");
		wait(15);
		const d = designs.goOn(id, 0, "Yes");
		// The 20 seconds at the first question are part of the step, too.
		expect(d.steps[0]).toMatchObject({
			text: "Two",
			seconds: 150,
			reply: "Yes",
			replySeconds: 15,
		});
	});

	it("counts the time at a question, also without an answer", async () => {
		const { designs, id, wait } = room();
		for (const i of STEPS.keys()) {
			wait(300);
			await designs.submit(id, i, "Step", "");
			wait(900);
			designs.goOn(id, i, "");
		}
		const d = designs.get(id);
		if (!d) throw new Error("no design");
		expect(designSession(d).answer_seconds).toEqual(
			STEPS.flatMap(() => [300, 900]),
		);
	});

	it("is dated by the day it was finished", async () => {
		const { designs, id, away } = room();
		await designs.submit(id, 0, "One", "");
		away(14 * 24 * 3600);
		expect(designSession(designs.finish(id, "")).date).toBe("2026-12-15");
	});

	it("does not count the time in which the page is closed", async () => {
		const { designs, id, wait, away } = room();
		for (let i = 0; i < 4; i++) {
			wait(60);
			away(12 * 3600);
			designs.beat(id);
		}
		// A browser that saves power may say so only once a minute.
		away(61);
		const d = await designs.submit(id, 0, "One", "");
		expect(d.steps[0]?.seconds).toBe(4 * 60 + 61);
	});

	it("keeps what was reviewed until a changed step is reviewed too", async () => {
		const { designs, id, wait } = room();
		await designs.submit(id, 0, "One", "");
		wait(20);
		const open = designs.change(id, 0, "Half a reply");
		expect(open).toMatchObject({ changing: true, current: 0 });
		expect(open.steps[0]).toMatchObject({ text: "One", review });
		expect(() => designs.goOn(id, 0, "")).toThrow("not been reviewed");
		expect(designSession(designs.finish(id, "")).turns).toMatchObject([
			{ answer: "One" },
			{ question: "How many?", answer: "Half a reply" },
		]);
	});

	it("drops the reply to a question that is no longer asked", async () => {
		const { designs, id } = room();
		await designs.submit(id, 0, "One", "");
		designs.change(id, 0, "To the first question");
		const d = await designs.submit(id, 0, "Two", "");
		expect(d).toMatchObject({ changing: false });
		expect(d.steps[0]).toMatchObject({ text: "Two", reply: "" });
	});

	it("ends with the reply that was being written", async () => {
		const { designs, id, wait } = room();
		wait(40);
		await designs.submit(id, 0, "One", "");
		wait(25);
		const session = designSession(designs.finish(id, " A million. "));
		expect(session.turns[1]?.answer).toBe("A million.");
		expect(session.answer_seconds).toEqual([40, 25]);
	});

	it("says while a review is running, and takes only the same step for it", async () => {
		const { designs, id } = room();
		const first = designs.submit(id, 3 - 3, "One", "");
		expect(designs.reviewing(id)).toBe(true);
		const same = designs.submit(id, 0, " One ", "");
		await expect(designs.submit(id, 0, "Other", "")).rejects.toThrow(
			"still being reviewed",
		);
		expect((await same).steps[0]?.text).toBe("One");
		await first;
		expect(designs.reviewing(id)).toBe(false);
	});

	it("drops a review that comes after the end", async () => {
		const { designs, id } = room();
		const late = designs.submit(id, 0, "One", "");
		const ended = designs.finish(id, "");
		expect(ended.finishedAt).not.toBeNull();
		expect(await late).toEqual(ended);
		expect(designs.get(id)).toEqual(ended);
		expect(designSession(ended).turns).toEqual([]);
	});

	it("goes on after the app was stopped during a review", () => {
		const dir = mkdtempSync(join(tmpdir(), "sloth-design-"));
		let at = new Date("2026-12-01T10:00:00Z");
		const open = () =>
			openDesigns(dir, {
				clock: () => at,
				review: () => new Promise(() => {}),
			});
		const before = open();
		const { id } = before.start({ problem, company: "", role: "" });
		void before.submit(id, 0, "One", "");
		const after = open();
		expect(after.beat(id)).toMatchObject({
			submitted: { text: "One", diagram: "" },
		});
		at = new Date(at.getTime() + 30_000);
		expect(after.beat(id).ran).toBe(30);
	});

	it("knows which ones something was done in", () => {
		const { designs, id } = room();
		expect(designs.beat(id).touched).toBe(false);
		expect(designs.beat(id, true).touched).toBe(true);
		expect(designs.beat(id).touched).toBe(true);
	});

	it("opens nothing outside its own folder", () => {
		const dir = mkdtempSync(join(tmpdir(), "sloth-design-"));
		const designs = openDesigns(dir, { review: async () => review });
		const { id } = designs.start({ problem, company: "", role: "" });
		const file = readFileSync(join(dir, "designs", `${id}.json`));
		writeFileSync(join(dir, "elsewhere.json"), file);
		expect(designs.get(id)).not.toBeNull();
		expect(designs.get("../elsewhere")).toBeNull();
		expect(() => designs.beat("../elsewhere")).toThrow("no such design");
	});

	it("keeps the answer when the review fails, and reviews one only once at a time", async () => {
		let fail = true;
		let calls = 0;
		const designs = openDesigns(mkdtempSync(join(tmpdir(), "sloth-design-")), {
			review: async () => {
				calls++;
				if (fail) throw new Error("no answer");
				return review;
			},
		});
		const { id } = designs.start({ problem, company: "", role: "" });
		await expect(designs.submit(id, 0, "One", "")).rejects.toThrow("no answer");
		expect(designs.get(id)).toMatchObject({
			submitted: { text: "One", diagram: "" },
		});
		expect(designs.get(id)?.steps[0]?.review).toBeNull();
		expect(designs.reviewing(id)).toBe(false);
		fail = false;
		await Promise.all([
			designs.submit(id, 0, "One", ""),
			designs.submit(id, 0, "One", ""),
		]);
		expect(calls).toBe(2);
	});

	it("is over after the last step and becomes a session", async () => {
		const { designs, id, wait } = room();
		for (const [i] of STEPS.entries()) {
			wait(60);
			await designs.submit(
				id,
				i,
				`Step ${i + 1}`,
				i === 3 ? "flowchart LR\n  a --> b" : "",
			);
			designs.goOn(id, i, i === 0 ? "A million a day." : "");
		}
		const done = designs.get(id);
		expect(done?.finishedAt).not.toBeNull();
		if (!done) return;
		const s = parseSession(serializeSession(designSession(done)));
		expect(s).toMatchObject({
			round: "system-design",
			source: "practice",
			design: "Webhook delivery",
			delivery: "typed",
		});
		expect(s.turns).toHaveLength(10);
		expect(s.turns[0]?.question).toContain("Design it.");
		expect(s.turns[1]).toMatchObject({
			question: "How many?",
			answer: "A million a day.",
		});
		expect(s.turns[6]?.answer).toContain("```mermaid\nflowchart LR");
		expect(s.answer_seconds).toEqual([60, 0, 60, 0, 60, 0, 60, 0, 60, 0]);
		expect(designs.list()).toHaveLength(1);
	});
});

it("gives the interviewer what was written and what code read from the diagram", async () => {
	const { designs, id } = room();
	await designs.submit(id, 0, "Deliver all.", "");
	designs.goOn(id, 0, "A million.");
	const d = designs.get(id);
	if (!d) throw new Error("no design");
	const at3 = {
		...d,
		role: "Engineer",
		current: 3,
		steps: d.steps.map((s, i) =>
			i === 3
				? {
						...s,
						text: "An API.",
						diagram: "flowchart LR\n a[API] -->|writes| b[DB]\n c[Cache]\n ->",
					}
				: s,
		),
	};
	const step = STEPS[3];
	expect(JSON.parse(reviewPrompt(at3, 3))).toEqual({
		problem: "Design it.",
		role: "Engineer",
		step: { title: step.title, asks: step.ask, covers: step.covers },
		steps: [
			{
				step: "Requirements",
				candidate: "Deliver all.",
				asked: "How many?",
				answered: "A million.",
			},
			{ step: "Entities", candidate: "" },
			{ step: "API", candidate: "" },
			{
				step: "High-level design",
				candidate: "An API.",
				diagram: {
					text: "flowchart LR\n a[API] -->|writes| b[DB]\n c[Cache]\n ->",
					components: ["API", "DB", "Cache"],
					connections: [{ from: "API", to: "DB", label: "writes" }],
					nothingConnectsTo: ["Cache"],
					unreadLines: [4],
				},
			},
		],
	});
	const r = await reviewStep(at3, 3, { model: "m", bin: STUB });
	expect(r.question).toContain("Cache");
	expect(r.open.length).toBeLessThanOrEqual(3);
});

it("counts a scored design for the design, not as a mock interview", async () => {
	const { designs, id } = room();
	await designs.submit(id, 0, "One", "");
	designs.goOn(id, 0, "");
	const d = designs.get(id);
	if (!d) throw new Error("no design");
	const session = designSession(d);
	const score = {
		version: 1,
		session: "s",
		at: "2026-12-01T12:00:00.000Z",
		model: "m",
		graded: "",
		verbatim: true,
		rubric: { version: 1, dimensions: [] },
		call: "hire",
		confidence: "medium",
		reason: "",
		dimensions: [],
		weakest: "",
		answers: [],
		droppedQuotes: 0,
	} satisfies Score;
	const count = (extra: Partial<typeof session>) =>
		countScores(emptyProgress(), [
			{ id: "s", session: { ...session, ...extra }, score },
		]).items;
	// Only a design that went through every step.
	expect(Object.keys(count({}))).toEqual([]);
	const whole = { questions: 5 };
	expect(count(whole)["design:webhook-delivery"]).toMatchObject({
		kind: "design",
		title: "Webhook delivery",
		history: [{ rating: "good", limit: 2700 }],
	});
	expect(Object.keys(count(whole))).toEqual(["design:webhook-delivery"]);
});

const ALL = [
	"scope",
	"model",
	"architecture",
	"depth",
	"trade-offs",
	"failure",
];
async function designed(steps: number) {
	const { designs, id } = room();
	for (let i = 0; i < steps; i++) {
		await designs.submit(id, i, `Step number ${i + 1}`, "");
		designs.goOn(id, i, "");
	}
	return designSession(designs.finish(id, ""));
}

it("grades a design on design, not on telling a story", async () => {
	const session = await designed(5);
	const { rubric, interview } = JSON.parse(gradePrompt(session, ""));
	expect(rubric.map((r: { id: string }) => r.id)).toEqual(ALL);
	expect(interview.format).toContain("step");
	expect(interview.format).not.toContain("ended");
	const s = await gradeSession(session, {
		id: "s",
		briefing: "",
		model: "m",
		bin: STUB,
	});
	expect(s.dimensions).toHaveLength(6);
});

it.each([
	[1, ["scope"], "Requirements"],
	[2, ["scope", "model"], "Requirements, Entities"],
	[3, ["scope", "model"], "Requirements, Entities, API"],
	[
		4,
		["scope", "model", "architecture", "trade-offs"],
		"Requirements, Entities, API, High-level design",
	],
])(
	"grades a design that ended after %i steps on those",
	async (n, ids, names) => {
		const session = await designed(n);
		const { rubric, interview } = JSON.parse(gradePrompt(session, ""));
		expect(rubric.map((r: { id: string }) => r.id)).toEqual(ids);
		expect(interview.format).toContain(`ended after these steps: ${names}.`);
		const score = await gradeSession(session, {
			id: "s",
			briefing: "",
			model: "m",
			bin: STUB,
		});
		expect(score.dimensions.map((d) => d.id)).toEqual(ids);
		// Too little to say how good someone is, so nothing is scheduled by it.
		expect(isPartial(session)).toBe(true);
		const before = emptyProgress();
		expect(countScores(before, [{ id: "s", session, score }])).toBe(before);
	},
);

it("takes only a design made here for one", async () => {
	const session = await designed(5);
	expect(designOf(session)).toBe("Webhook delivery");
	expect(isPartial(session)).toBe(false);
	// "design" can stand in a session that career-ops or a person wrote.
	expect(designOf({ ...session, source: "mock" })).toBeNull();
	expect(designOf({ ...session, design: 3 })).toBeNull();
	const { rubric } = JSON.parse(
		gradePrompt({ ...session, source: "mock" }, ""),
	);
	expect(rubric.map((r: { id: string }) => r.id)).not.toContain("scope");
});

it.each([
	[2970, "good"],
	[2971, "hard"],
	[3600, "hard"],
])("after %i seconds of 2700 it counts as %s", (seconds, rating) => {
	const at = "2026-12-01T12:00:00.000Z";
	const session = {
		company: "practice",
		role: "",
		round: "system-design" as const,
		date: "2026-12-01",
		source: "practice" as const,
		questions: 5,
		design: "Webhook delivery",
		answer_seconds: [seconds],
		notes: "",
		turns: [{ question: "q", competencies: [], answer: "a" }],
	};
	const score = scoreOf(
		session,
		{
			dimensions: [
				"scope",
				"model",
				"architecture",
				"depth",
				"trade-offs",
				"failure",
			].map((id) => ({
				id: id as "scope",
				level: 3 as const,
				why: "",
				quotes: [],
				question: "q",
			})),
			answers: [],
			reason: "",
			call: "hire",
			confidence: "high",
		},
		{ id: "s", model: "m", at },
	);
	const p = countScores(emptyProgress(), [{ id: "s", session, score }]);
	expect(p.items["design:webhook-delivery"]?.history).toMatchObject([
		{ rating, seconds },
	]);
	// Nothing changed, so nothing is counted again.
	expect(countScores(p, [{ id: "s", session, score }])).toBe(p);
});

it("can be ended before the last step, and keeps what was reviewed", async () => {
	const { designs, id } = room();
	await designs.submit(id, 0, "One", "");
	designs.goOn(id, 0, "");
	const d = designs.finish(id, "");
	expect(d.finishedAt).not.toBeNull();
	expect(designSession(d)).toMatchObject({ questions: 1 });
	expect(designSession(d).turns).toHaveLength(2);
	await expect(designs.submit(id, 1, "Two", "")).rejects.toThrow("ended");
});
