import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { emptyProgress, schedule } from "./schedule";
import {
	countScores,
	DIMENSIONS,
	type Grade,
	GradeSchema,
	gradePrompt,
	gradeSession,
	parseScore,
	type Score,
	scoreOf,
	serializeScore,
} from "./score";
import { SessionSchema } from "./sessions";

const session = SessionSchema.parse({
	company: "Halcyon Health",
	role: "Staff Engineer",
	round: "behavioral",
	date: "2099-02-03",
	source: "mock",
	delivery: "typed",
	answer_seconds: [30, 12],
	turns: [
		{
			question: "Tell me about a rewrite you stopped.",
			competencies: ["conflict"],
			answer:
				"Um, two engineers wanted a rewrite. I ran a two-week spike and we kept the old service.",
		},
		{
			question: "What did it cost?",
			competencies: [],
			answer: "I think we lost a week.",
		},
	],
});

const grade = (over: Partial<Grade> = {}): Grade => ({
	call: "hire",
	confidence: "medium",
	reason: "Clear about the decision.",
	dimensions: DIMENSIONS.map((d) => ({
		id: d.id,
		level: d.id === "evidence" ? 2 : 3,
		why: `About ${d.label}.`,
		quotes: [{ question: 1, text: "I ran a two-week spike" }],
		question: `A new question about ${d.id}?`,
	})),
	answers: [
		{
			question: 1,
			status: "solid",
			gap: "No number for the result.",
			quote: "we kept the old service",
			next: "Say what the spike measured.",
		},
		{
			question: 2,
			status: "thin",
			gap: "No cause.",
			quote: null,
			next: "Name who paid for it.",
		},
	],
	...over,
});
const options = {
	id: "s1",
	model: "test",
	at: "2099-02-03T10:00:00.000Z",
};
const score = (over: Partial<Grade> = {}, s = session): Score =>
	scoreOf(s, grade(over), options);

describe("a score", () => {
	it("drops and counts a quote the candidate did not say", () => {
		const s = score({
			dimensions: grade().dimensions.map((d, i) =>
				i === 0
					? {
							...d,
							quotes: [
								{ question: 1, text: "I ran a two-week spike" },
								{ question: 1, text: "I saved two million" },
								{ question: 1, text: "Tell me about a rewrite" },
							],
						}
					: d,
			),
			answers: grade().answers.map((a) => ({
				...a,
				quote: "we never said this",
			})),
		});
		expect(s.dimensions[0]?.quotes).toEqual([
			{ question: 1, text: "I ran a two-week spike" },
		]);
		expect(s.answers.map((a) => a.quote)).toEqual([null, null]);
		expect(s.droppedQuotes).toBe(4);
	});

	it("accepts other spacing, case and quote marks, and finds the right answer", () => {
		const s = score({
			answers: [],
			dimensions: grade().dimensions.map((d) => ({
				...d,
				quotes: [
					{ question: 1, text: "“i think  we lost a week.”" },
					{ question: 9, text: "two\nengineers wanted" },
				],
			})),
		});
		expect(s.dimensions[0]?.quotes).toEqual([
			{ question: 2, text: "I think we lost a week" },
			{ question: 1, text: "two engineers wanted" },
		]);
		expect(s.droppedQuotes).toBe(0);
	});

	it("shows what was said, not how the model wrote it", () => {
		const turn = {
			question: "How did it go?",
			competencies: [],
			answer: "We grew −5% in Q1, about $5 million. यह मेरी टीम थी।",
		};
		const s = scoreOf(
			{ ...session, answer_seconds: [1], turns: [turn] },
			grade({
				answers: [],
				dimensions: grade().dimensions.map((d) => ({
					...d,
					quotes: [
						{ question: 1, text: "We grew +5% in Q1" },
						{ question: 1, text: "about €5 million" },
						{ question: 1, text: "5% in Q1" },
						{ question: 1, text: "यह मेरा टीम थी" },
					],
				})),
			}),
			options,
		);
		expect(s.dimensions[0]?.quotes.map((q) => q.text)).toEqual([
			"We grew −5% in Q1",
			"about $5 million",
			"−5% in Q1",
		]);
	});

	it("leaves out sentences with words or counts nobody checked", () => {
		const s = score({
			reason:
				'You said "I have never shipped anything" twice. The decision was clear.',
			dimensions: grade().dimensions.map((d) => ({
				...d,
				why: "You used 14 filler words. “I ran a two-week spike” is concrete.",
			})),
			answers: grade().answers.map((a) => ({
				...a,
				gap: "At “we hired forty people” you lost me.",
			})),
		});
		expect(s.reason).toBe("The decision was clear.");
		expect(s.dimensions[0]?.why).toBe("“I ran a two-week spike” is concrete.");
		expect(s.answers[0]?.gap).toBeNull();
	});

	it("does not take a word or part of a word for a quote", () => {
		const s = score({
			answers: [],
			dimensions: grade().dimensions.map((d) => ({
				...d,
				quotes: [
					{ question: 1, text: "I" },
					{ question: 1, text: "wo engineers wanted a rew" },
				],
			})),
		});
		expect(s.dimensions.flatMap((d) => d.quotes)).toEqual([]);
	});

	it("counts in code, whatever the model returns", () => {
		const s = scoreOf(
			session,
			GradeSchema.parse({
				...grade(),
				words: 9999,
				answers: grade().answers.map((a) => ({
					...a,
					words: 9999,
					fillers: { um: 50 },
				})),
			}),
			options,
		);
		expect(JSON.stringify(s)).not.toContain("9999");
		expect(s.answers[0]?.measures).toMatchObject({
			words: 17,
			seconds: 30,
			fillers: { um: 1 },
		});
		expect(s.answers[1]?.measures?.hedges).toEqual({ "i think": 1 });
	});

	it("has one entry for every answer, even if the model skips or repeats one", () => {
		const [a] = grade().answers;
		if (!a) throw new Error("no answer");
		const s = score({
			answers: [a, { ...a, gap: "again" }, { ...a, question: 7 }],
		});
		expect(s.answers.map((x) => [x.question, x.status])).toEqual([
			[1, "solid"],
			[2, null],
		]);
		expect(s.answers[0]?.gap).toBe("No number for the result.");
	});

	it("picks the weakest dimension in code", () => {
		expect(score().weakest).toBe("evidence");
		// A tie goes to the one that comes first in the rubric.
		expect(
			score({
				dimensions: grade()
					.dimensions.map((d) => ({ ...d, level: 2 as const }))
					.reverse(),
			}).weakest,
		).toBe(DIMENSIONS[0]?.id);
	});

	it("refuses a grade that leaves a dimension out", () => {
		expect(() => score({ dimensions: grade().dimensions.slice(1) })).toThrow(
			/expected form/,
		);
	});

	it("judges delivery only when the words are the candidate's own", () => {
		const { delivery: _, answer_seconds: __, ...rest } = session;
		const told = SessionSchema.parse({ ...rest, source: "debrief" });
		const s = scoreOf(told, grade(), options);
		expect(s.verbatim).toBe(false);
		expect(s.dimensions.map((d) => d.id)).not.toContain("delivery");
		expect(s.answers.every((a) => a.measures === null)).toBe(true);
		expect(score().dimensions.map((d) => d.id)).toContain("delivery");
		expect(gradePrompt(told, "").includes('"measured"')).toBe(false);
		expect(gradePrompt(session, "")).toContain('"measured"');
		const given = (delivery: string) =>
			JSON.parse(gradePrompt({ ...session, delivery }, "")).interview.answers;
		expect(given("typed")).toBe("typed");
		expect(given("spoken")).toBe("spoken, written down by a program");
		expect(given("mixed")).toBe(
			"some typed, some spoken and written down by a program",
		);
	});

	it("looks for names to keep quiet in every answer, also of an import", () => {
		const { delivery: _, answer_seconds: __, ...rest } = session;
		const told = SessionSchema.parse({ ...rest, source: "debrief" });
		const names = ["Old Service"];
		for (const s of [told, session]) {
			const made = scoreOf(s, grade(), { ...options, names });
			expect(made.answers.map((a) => a.names)).toEqual([["Old Service"], []]);
			const [first, second] = JSON.parse(gradePrompt(s, "", names)).transcript;
			expect(first.names).toEqual(["Old Service"]);
			expect(second.names).toBeUndefined();
		}
	});

	it("does not show a quote from another answer beside this one", () => {
		const [a] = grade().answers;
		if (!a) throw new Error("no answer");
		const s = score({
			answers: [{ ...a, question: 2, quote: "we kept the old service" }],
		});
		expect(s.answers[1]?.quote).toBeNull();
	});

	it("keeps the rubric it was made with and survives its file", () => {
		const s = score();
		expect(s.rubric.dimensions.map((d) => d.id)).toEqual(
			s.dimensions.map((d) => d.id),
		);
		expect(s.rubric.dimensions[0]?.levels).toHaveLength(4);
		expect(parseScore(serializeScore(s))).toEqual(s);
		expect(() => parseScore("{")).toThrow(/damaged/);
	});
});

describe("grading", () => {
	const bin = fileURLToPath(
		new URL("../test-support/stub-claude.mjs", import.meta.url),
	);
	it("asks Claude and returns a checked score", async () => {
		const s = await gradeSession(session, {
			id: "s1",
			briefing: "",
			model: "test",
			bin,
		});
		expect(s.call).toBe("no-hire");
		expect(s.weakest).toBe("evidence");
		expect(s.dimensions.flatMap((d) => d.quotes)).not.toEqual([]);
		// The stand-in also returns one made-up quote.
		expect(s.droppedQuotes).toBe(1);
	});
	it("refuses a session without answers", async () => {
		await expect(
			gradeSession(
				{
					...session,
					turns: [{ question: "a", competencies: [], answer: " " }],
				},
				{ id: "s1", briefing: "", model: "test", bin },
			),
		).rejects.toThrow(/no answers/);
	});
});

describe("what comes back", () => {
	const entry = (id: string, s: Score, source = "mock" as const) => ({
		id,
		session: { ...session, source, date: `2099-02-0${id}`, questions: 3 },
		score: { ...s, session: id },
	});

	it("queues a new question on the weakest dimension and counts the mock", () => {
		const p = countScores(emptyProgress(), [entry("3", score())]);
		expect(p.items["question:evidence"]).toMatchObject({
			kind: "question",
			title: "A new question about evidence?",
			history: [{ ref: "3", rating: "hard" }],
		});
		expect(Object.keys(p.items).sort()).toEqual([
			"mock:halcyon-health",
			"question:evidence",
		]);
		expect(p.items["mock:halcyon-health"]?.history).toMatchObject([
			{ rating: "good", seconds: 42 },
		]);
		expect(schedule(p).map((i) => i.key)).toEqual(["question:evidence"]);
	});

	it("moves a queued dimension on with every later session, once each", () => {
		const better = score({
			call: "no-hire",
			dimensions: grade().dimensions.map((d) => ({
				...d,
				level: d.id === "ownership" ? 1 : 4,
				question: `Second ${d.id}?`,
			})),
		});
		const both = [entry("3", score()), entry("4", better)];
		const p = countScores(emptyProgress(), both);
		expect(p.items["question:evidence"]).toMatchObject({
			title: "Second evidence?",
			history: [{ rating: "hard" }, { rating: "easy" }],
		});
		expect(p.items["question:ownership"]?.history).toMatchObject([
			{ rating: "again" },
		]);
		expect(p.items["mock:halcyon-health"]?.history).toHaveLength(2);
		expect(countScores(p, both)).toBe(p);
	});

	it("replaces a result when the session is scored again", () => {
		const first = countScores(emptyProgress(), [entry("3", score())]);
		const later = {
			...score({
				call: "no-hire",
				confidence: "high",
				dimensions: grade().dimensions.map((d) => ({
					...d,
					level: d.id === "ownership" ? 1 : 3,
				})),
			}),
			at: "2099-02-04T10:00:00.000Z",
		};
		const p = countScores(first, [entry("3", later)]);
		expect(p.items["question:evidence"]).toBeUndefined();
		expect(p.items["question:ownership"]?.history).toMatchObject([
			{ ref: "3", rating: "again" },
		]);
		expect(p.items["mock:halcyon-health"]?.history).toMatchObject([
			{ rating: "again" },
		]);
		expect(countScores(p, [entry("3", later)])).toBe(p);
	});

	it("gives the same schedule whatever order sessions are scored in", () => {
		const strong = score({
			dimensions: grade().dimensions.map((d) => ({
				...d,
				level: d.id === "ownership" ? 3 : 4,
				question: `Newer ${d.id}?`,
			})),
		});
		const old = entry("3", score());
		const recent = entry("4", strong);
		const inOrder = countScores(emptyProgress(), [old, recent]);
		const first = countScores(emptyProgress(), [recent]);
		expect(countScores(first, [old, recent])).toEqual(inOrder);
		expect(inOrder.items["question:evidence"]).toMatchObject({
			title: "Newer evidence?",
			history: [{ ref: "3" }, { ref: "4" }],
		});
		// One that cannot be read right now still does.
		expect(countScores(inOrder, [recent], new Set(["3"]))).toBe(inOrder);
		// A deleted session no longer counts.
		expect(countScores(inOrder, [recent])).toEqual(first);
	});

	it("counts only whole interviews with a sure enough grade as a mock", () => {
		const mockOf = (s: Score, questions?: number) => {
			const e = entry("3", s);
			const p = countScores(emptyProgress(), [
				{ ...e, session: { ...e.session, questions } },
			]);
			return p.items["mock:halcyon-health"]?.history.map((r) => r.rating);
		};
		expect(mockOf(score(), 3)).toEqual(["good"]);
		// Practising one question again says nothing about a whole interview.
		expect(mockOf(score(), 1)).toBeUndefined();
		expect(mockOf(score(), 2)).toBeUndefined();
		// From before the number was written down, or from another program, which
		// does not say what was a follow-up.
		expect(mockOf(score())).toBeUndefined();
		const turns = Array.from({ length: 5 }, () => session.turns).flat();
		const e = entry("3", score());
		const long = { ...e.session, questions: undefined, turns };
		expect(
			countScores(emptyProgress(), [{ ...e, session: long }]).items[
				"mock:halcyon-health"
			],
		).toBeDefined();
		expect(mockOf(score({ confidence: "low" }), 3)).toEqual(["hard"]);
	});

	it("counts again what an older version counted differently", () => {
		const e = entry("3", score({ confidence: "low" }));
		const p = countScores(emptyProgress(), [e]);
		const old = structuredClone(p);
		const [result] = old.items["mock:halcyon-health"]?.history ?? [];
		if (!result) throw new Error("no result");
		result.rating = "good";
		expect(countScores(old, [e])).toEqual(p);
	});

	it("dates an old session by the day it was held, not the day of its score", () => {
		const late = { ...score(), at: "2099-03-01T10:00:00.000Z" };
		const p = countScores(emptyProgress(), [entry("3", late)]);
		const at = p.items["question:evidence"]?.history[0]?.at ?? "";
		expect(at.slice(0, 10)).toBe("2099-02-03");
	});

	it("keeps what an unreadable session counted when another is new", () => {
		const p = countScores(emptyProgress(), [entry("3", score())]);
		const q = countScores(p, [entry("4", score())], new Set(["3"]));
		const refs = q.items["question:evidence"]?.history.map((r) => r.ref);
		expect(refs?.sort()).toEqual(["3", "4"]);
	});

	it("does not count a real interview as a mock", () => {
		const p = countScores(emptyProgress(), [
			{
				...entry("3", score()),
				session: { ...session, source: "debrief" as const },
			},
		]);
		expect(Object.keys(p.items)).toEqual(["question:evidence"]);
	});
});
