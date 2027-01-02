import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	makePlan,
	type PlanDraft,
	parsePlan,
	planOf,
	planSources,
	serializePlan,
	withoutClaims,
} from "./plan";
import { openWorkspace } from "./workspace";

const root = fileURLToPath(
	new URL("../../../fixtures/career-ops", import.meta.url),
);
const slug = "northwind-robotics-senior-platform-engineer";
const ws = openWorkspace(root);
const sources = planSources(ws, slug);

const question = (over: Partial<PlanDraft["questions"][0]> = {}) => ({
	question: "How would you find a message that a queue lost?",
	competency: "technical-depth",
	source: "Build a small in-memory store, then extend it three times.",
	strong: ["Counts on both sides before guessing"],
	weak: ["Adds more logging and hopes"],
	followUps: ["What if the counter itself is wrong?"],
	story: "The queue that ate Tuesday",
	...over,
});
const draft = (over: Partial<PlanDraft> = {}): PlanDraft => ({
	topics: [
		{
			topic: "Idempotent consumers",
			stance: "go-deep",
			why: "The post names at-least-once delivery.",
		},
	],
	questions: [question()],
	...over,
});
const plan = (d: PlanDraft) =>
	planOf(d, sources, {
		slug,
		model: "test",
		at: "2099-01-01T00:00:00.000Z",
	});

describe("a company plan", () => {
	it("labels a question without a source in the prep file as inferred", () => {
		const p = plan(
			draft({
				questions: [
					question(),
					question({ source: null }),
					question({ source: "They always ask about sharding keys" }),
					question({ source: "at the" }),
				],
			}),
		);
		expect(p.questions.map((q) => q.inferred)).toEqual([
			false,
			true,
			true,
			true,
		]);
		expect(p.questions[2]?.source).toBeNull();
	});

	it("knows what was asked there before, and that this is no guess", () => {
		expect(sources.asked).toContainEqual({
			question: "What is your notice period?",
			status: "good",
			note: "",
		});
		const p = plan(
			draft({
				questions: [question({ source: "What is your notice period?" })],
			}),
		);
		expect(p.questions[0]).toMatchObject({
			inferred: false,
			source: "What is your notice period?",
		});
	});

	it("believes that they were asked over what the research guessed", () => {
		const guess = "How would you find a message that a queue lost?";
		const p = planOf(
			draft({ questions: [question({ source: guess })] }),
			{
				...sources,
				asked: [{ question: guess, status: "gap", note: "" }],
			},
			{ slug, model: "test", at: "2099-01-01T00:00:00.000Z" },
		);
		expect(p.questions[0]).toMatchObject({ inferred: false, source: guess });
	});

	it("is made without a question bank that cannot be read", () => {
		const broken = {
			...ws,
			read: (path: string) => {
				if (path.endsWith("question-bank.md")) throw new Error("not UTF-8");
				return ws.read(path);
			},
		};
		expect(planSources(broken, slug).asked).toEqual([]);
	});

	it("accepts a short reported question, and keeps what the prep file inferred", () => {
		const p = plan(
			draft({
				questions: [
					question({ source: "Why Northwind?" }),
					question({
						source: "How would you find a message that a queue lost?",
					}),
				],
			}),
		);
		expect(p.questions.map((q) => q.inferred)).toEqual([false, true]);
	});

	it("never calls a guess reported, however it was copied", () => {
		const p = plan(
			draft({
				questions: [
					question({
						source:
							"How would you find a message that a queue lost? — [inferred from JD]",
					}),
					question({
						source: "- Why Northwind? — [source: Glassdoor (2026-09)]",
					}),
					question({
						question: "Tell me about something you owned.",
						source: "**What they evaluate:** ownership and judgement",
					}),
				],
			}),
		);
		expect(p.questions.map((q) => q.inferred)).toEqual([true, false, true]);
		// What it rests on can still be shown.
		expect(p.questions[2]?.source).toContain("ownership and judgement");
	});

	it("rejects lines that make a claim the user took back", () => {
		const p = plan(
			draft({
				topics: [
					...draft().topics,
					{
						topic: "Queues",
						stance: "go-deep",
						why: "You designed the original queue.",
					},
				],
				questions: [
					question({
						strong: [
							"Says you designed the original queue at Lumen",
							"Counts on both sides before guessing",
						],
						// An interviewer may well ask about it.
						followUps: ["Did you design the original queue?"],
					}),
				],
			}),
		);
		expect(p.questions[0]?.strong).toEqual([
			"Counts on both sides before guessing",
		]);
		expect(p.questions[0]?.followUps).toHaveLength(1);
		expect(p.topics[1]?.why).toBe("");
		expect(p.rejectedLines).toBe(2);
	});

	it("knows the claims of every story, and the retracted ones", () => {
		const own = sources.stories.flatMap((s) => s.doNotClaim);
		expect(own.length).toBeGreaterThan(0);
		for (const claim of own) expect(sources.claims).toContain(claim);
		expect(sources.claims.length).toBeGreaterThan(own.length);
	});

	it("checks topic titles, and a claim taken back after the plan was made", () => {
		const topic = (t: string) => ({
			topic: t,
			stance: "go-deep" as const,
			why: "The post asks for it.",
		});
		const p = plan(
			draft({
				topics: [
					topic("How I designed the original queue"),
					topic("Idempotent consumers"),
				],
			}),
		);
		expect(p.topics.map((t) => t.topic)).toEqual(["Idempotent consumers"]);
		expect(p.rejectedLines).toBe(1);
		const later = withoutClaims(p, ["Counts on both sides before guessing"]);
		expect(later.questions[0]?.strong).toEqual([]);
		expect(later.rejectedLines).toBe(2);
		expect(withoutClaims(p, [])).toEqual(p);
	});

	it("links only stories that exist, and keeps competencies it knows", () => {
		const p = plan(
			draft({
				questions: [
					question(),
					question({ story: "A story nobody wrote", competency: "magic" }),
				],
			}),
		);
		expect(p.questions.map((q) => q.story)).toEqual([
			"the-queue-that-ate-tuesday",
			null,
		]);
		expect(p.questions.map((q) => q.competency)).toEqual([
			"technical-depth",
			null,
		]);
	});

	it("survives its file, and a damaged one is an error", () => {
		const p = plan(draft());
		expect(parsePlan(serializePlan(p))).toEqual(p);
		expect(() => parsePlan("{")).toThrow(/damaged/);
	});

	it("gives Claude the prep, the stories and the rules, in the prompt only", async () => {
		const bin = fileURLToPath(
			new URL("../test-support/stub-claude.mjs", import.meta.url),
		);
		const p = await makePlan(sources, { slug, model: "test", bin });
		expect(p.questions.length).toBeGreaterThan(1);
		expect(p.questions.some((q) => q.inferred)).toBe(true);
		expect(p.rejectedLines).toBe(1);
	});

	it("needs something to plan from", () => {
		expect(() => planSources(openWorkspace(root), "nobody")).toThrow(
			/nothing to plan from/,
		);
		expect(readFileSync(`${root}/interview-prep/${slug}.md`, "utf8")).toContain(
			"Interview Intel",
		);
	});
});
