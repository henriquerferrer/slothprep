import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	AI_RUBRIC,
	type AiEvent,
	ASSISTANT_SYSTEM,
	aiReviewOf,
	aiReviewPrompt,
	analyseAiUse,
	openAssistant,
	parseAiReview,
	reviewAiUse,
	serializeAiReview,
	timelineOf,
} from "./ai-drill";
import { type Files, openAttempts } from "./attempts";
import type { Chat } from "./claude";
import { loadDrills } from "./drills";
import { countAttempts, emptyProgress } from "./schedule";

const DRILLS = loadDrills(
	fileURLToPath(new URL("../../../drills", import.meta.url)),
);
const STUB = fileURLToPath(
	new URL("../test-support/stub-claude.mjs", import.meta.url),
);
const block = (search: string, replace: string) =>
	`<<<<<<< SEARCH\n${search}\n=======\n${replace}\n>>>>>>> REPLACE`;

describe("analyseAiUse", () => {
	const at = (seconds: number) =>
		new Date(Date.parse("2026-12-01T10:00:00Z") + seconds * 1000).toISOString();
	const code = (text: string): Files => ({ "solution.py": text });
	const start: AiEvent = { type: "start", at: at(0), files: code("class S:") };
	const prompt = (
		s: number,
		n: number,
		text: string,
		files: string,
	): AiEvent => ({
		type: "prompt",
		at: at(s),
		n,
		text,
		files: code(files),
	});
	const reply = (s: number, n: number, text: string): AiEvent => ({
		type: "reply",
		at: at(s),
		n,
		text,
	});
	const accept = (
		s: number,
		n: number,
		edit: number,
		files: string,
	): AiEvent => ({
		type: "accept",
		at: at(s),
		key: `${s}`,
		n,
		edit,
		files: code(files),
	});
	const run = (s: number, files: string, passed = 1): AiEvent => ({
		type: "run",
		at: at(s),
		level: 1,
		passed,
		total: 2,
		files: code(files),
	});
	const end = (s: number, files: string): AiEvent => ({
		type: "end",
		at: at(s),
		files: code(files),
	});

	it("counts what was asked, offered, taken, tested and changed", () => {
		const one = "class S:\n    total = 0";
		const two = "class S:\n    total = 0\n    limit = 9";
		const mine = "class S:\n    total = 0\n    limit = 10\n    mine = True";
		expect(
			analyseAiUse([
				start,
				prompt(200, 1, "Add a total.", "class S:"),
				reply(210, 1, block("class S:", one)),
				accept(215, 1, 0, one),
				run(220, one),
				prompt(260, 2, "Now a limit.", one),
				reply(
					270,
					2,
					`${block("x", "y")}\n${block("    total = 0", "    total = 0\n    limit = 9")}`,
				),
				accept(280, 2, 1, two),
				prompt(300, 3, "Why?", mine),
				reply(310, 3, "Because."),
				end(400, mine),
			]),
		).toEqual({
			prompts: 3,
			firstAfter: 200,
			offered: 3,
			taken: 2,
			tested: 1,
			changed: 1,
			runs: 1,
			newLines: 3,
			assistantLines: 1,
		});
	});

	const A = block("class S:", "class S:\n    total = 0");
	const B = block("    total = 0", "    total = 0\n    limit = 9");
	const withA = "class S:\n    total = 0";
	const withBoth = "class S:\n    total = 0\n    limit = 9";
	/** Both are offered, then this happens. */
	const after = (...events: AiEvent[]) =>
		analyseAiUse([
			start,
			prompt(1, 1, "a", "class S:"),
			reply(2, 1, `${A}\n${B}`),
			...events,
		]);

	it("looks at each change that was applied", () => {
		// The first was tested, the second was not.
		expect(
			after(
				accept(3, 1, 0, withA),
				run(4, withA),
				accept(5, 1, 1, withBoth),
				end(9, withBoth),
			),
		).toMatchObject({ offered: 2, taken: 2, tested: 1, changed: 0 });
		// One run is enough for both.
		expect(
			after(
				accept(3, 1, 0, withA),
				accept(5, 1, 1, withBoth),
				run(6, withBoth),
				end(9, withBoth),
			),
		).toMatchObject({ taken: 2, tested: 2, changed: 0 });
		// Written by hand between the two.
		const mine = "class S:\n    total = 1\n    total = 0";
		expect(
			after(
				accept(3, 1, 0, withA),
				accept(5, 1, 1, `${mine}\n    limit = 9`),
				end(9, `${mine}\n    limit = 9`),
			),
		).toMatchObject({ taken: 2, tested: 0, changed: 1 });
	});

	it("says only what the log shows, also when a change was undone", () => {
		// Taking it back is a change of the code, too.
		const undone = [
			accept(3, 1, 0, withA),
			run(4, "class S:"),
			end(9, "class S:"),
		];
		expect(after(...undone)).toMatchObject({ taken: 1, tested: 1, changed: 1 });
		// Applied once more, it is still the same change.
		expect(
			after(
				accept(3, 1, 0, withA),
				accept(5, 1, 0, withA),
				run(6, withA),
				end(9, withA),
			),
		).toMatchObject({ taken: 1, tested: 1, changed: 1 });
		// Written by hand only after the next change, which is the one it counts for.
		expect(
			after(
				accept(3, 1, 0, withA),
				accept(5, 1, 1, withBoth),
				end(9, `${withBoth}\n    mine = 1`),
			),
		).toMatchObject({ taken: 2, tested: 0, changed: 1 });
	});

	it("does not take a test after the next question for one before it", () => {
		expect(
			after(
				accept(3, 1, 0, withA),
				prompt(4, 2, "b", withA),
				reply(5, 2, "Yes."),
				run(6, withA),
				end(9, withA),
			),
		).toMatchObject({ taken: 1, tested: 0 });
	});

	it("knows whose lines they are, also when they were copied by hand", () => {
		const m = analyseAiUse([
			start,
			run(5, "class S:\n    own = 1"),
			prompt(10, 1, "More.", "class S:\n    own = 1"),
			reply(12, 1, "```python\nclass S:\n    own = 1\n    theirs = 2\n```"),
			end(20, "class S:\n    own = 1\n    theirs = 2\n    later = 3\n\n    }"),
		]);
		expect(m).toMatchObject({ newLines: 3, assistantLines: 1, taken: 0 });
	});

	it("does not count a question that got no answer", () => {
		expect(
			analyseAiUse([
				start,
				prompt(5, 1, "Hello?", "class S:"),
				end(9, "class S:"),
			]),
		).toMatchObject({ prompts: 0, firstAfter: null });
	});
});

function room(replies: (string | Error | Promise<string>)[] = []) {
	const state = mkdtempSync(join(tmpdir(), "sloth-ai-"));
	const attempts = openAttempts(state, DRILLS);
	const sent: string[][] = [];
	const assistant = openAssistant(attempts, {
		chat: () => {
			const mine: string[] = [];
			sent.push(mine);
			let open = true;
			return {
				get open() {
					return open;
				},
				async send(text, onText) {
					mine.push(text);
					const next = await (replies.shift() ?? "Yes.");
					if (next instanceof Error) {
						open = false;
						throw next;
					}
					onText?.(next.slice(0, 2));
					onText?.(next.slice(2));
					return next;
				},
				close() {
					open = false;
				},
			} satisfies Chat;
		},
	});
	const { id } = attempts.start("cache", true);
	return { state, attempts, assistant, id, sent };
}
const starter = DRILLS.find((d) => d.id === "cache")?.starter[0]?.text ?? "";

describe("openAssistant", () => {
	it("is only there in an attempt that began with one", async () => {
		const { attempts, assistant } = room();
		const alone = attempts.start("kv-store");
		expect(alone.assisted).toBe(false);
		await expect(assistant.ask(alone.id, "Help.")).rejects.toThrow(
			"without an assistant",
		);
	});

	it("is not replaced by an attempt that began without one", () => {
		const { attempts, id } = room();
		// To go on with what is open, nobody has to say how it began.
		expect(attempts.start("cache").id).toBe(id);
		attempts.start("kv-store");
		expect(() => attempts.start("kv-store", true)).toThrow(
			"already open, without an assistant",
		);
	});

	it("gets the code with a question, and again only when it changed", async () => {
		const { attempts, assistant, id, sent } = room(["One.", "Two.", "Three."]);
		const parts: string[] = [];
		await assistant.ask(id, " What is this? ", (p) => parts.push(p));
		expect(parts.join("")).toBe("One.");
		await assistant.ask(id, "And now?");
		attempts.save(id, { "solution.py": "x = 1\n" });
		await assistant.ask(id, "And this?");
		expect(sent).toHaveLength(1);
		expect(sent[0]?.[0]).toContain("What is this?");
		expect(sent[0]?.[0]).toContain(starter.trim());
		expect(sent[0]?.[1]).not.toContain(starter.trim());
		expect(sent[0]?.[2]).toContain("x = 1");
		// Neither the task nor the tests are given to it.
		const drill = DRILLS.find((d) => d.id === "cache");
		for (const message of [ASSISTANT_SYSTEM, ...(sent[0] ?? [])]) {
			expect(message).not.toContain(drill?.levels[0]?.brief.slice(0, 60));
		}
		expect(assistant.talk(id).events).toMatchObject([
			{ type: "prompt", n: 1, text: "What is this?" },
			{ type: "reply", n: 1, text: "One." },
			{ type: "prompt", n: 2 },
			{ type: "reply", n: 2 },
			{ type: "prompt", n: 3 },
			{ type: "reply", n: 3 },
		]);
	});

	it("keeps nothing of a question that failed, and then tells a new one what was said", async () => {
		const { assistant, id, sent } = room(["One.", new Error("gone"), "Two."]);
		await assistant.ask(id, "First?");
		await expect(assistant.ask(id, "Second?")).rejects.toThrow("gone");
		expect(assistant.talk(id)).toMatchObject({ asking: false });
		expect(assistant.talk(id).events).toHaveLength(2);
		await assistant.ask(id, "Second, again?");
		expect(sent).toHaveLength(2);
		expect(sent[1]?.[0]).toContain("First?");
		expect(sent[1]?.[0]).toContain("One.");
		expect(sent[1]?.[0]).toContain("Second, again?");
	});

	it("keeps what was applied while an answer fails or comes too late", async () => {
		const files = { "solution.py": "new = 1\n" };
		for (const ending of ["fails", "late"] as const) {
			let settle = () => {};
			const second = new Promise<string>((done, fail) => {
				settle = () =>
					ending === "late" ? done("Two.") : fail(new Error("gone"));
			});
			const { attempts, assistant, id } = room([
				block("old", "new = 1"),
				second,
			]);
			await assistant.ask(id, "First?");
			const asked = assistant.ask(id, "Second?").catch(() => {});
			assistant.take(id, [{ key: "a", n: 1, edit: 0, files }]);
			if (ending === "late") attempts.finish(id);
			settle();
			await asked;
			expect(assistant.talk(id).events.map((e) => e.type)).toEqual([
				"prompt",
				"reply",
				"accept",
			]);
		}
	});

	it("forgets a question that slothprep was stopped in", async () => {
		const { attempts, assistant, id } = room(["One.", "Two."]);
		await assistant.ask(id, "First?");
		const { events } = assistant.talk(id);
		attempts.saveBeside(
			id,
			"assistant.json",
			JSON.stringify({
				version: 1,
				events: [...events, { ...events[0], n: 2, text: "Lost?" }],
			}),
		);
		await assistant.ask(id, "Second?");
		expect(
			assistant.talk(id).events.map((e) => (e.type === "prompt" ? e.text : "")),
		).toEqual(["First?", "", "Second?", ""]);
	});

	it("answers one question at a time, and none after the end", async () => {
		const { attempts, assistant, id } = room();
		const first = assistant.ask(id, "One?");
		expect(assistant.talk(id).asking).toBe(true);
		const second = assistant.ask(id, "Two?");
		attempts.finish(id);
		await expect(second).rejects.toThrow("still answering");
		await first;
		expect(assistant.talk(id).events).toEqual([]);
		await expect(assistant.ask(id, "Three?")).rejects.toThrow("finished");
		await expect(assistant.ask(id, " ")).rejects.toThrow();
	});

	it("logs what was applied, once, and only what was offered", async () => {
		const { attempts, assistant, id } = room([
			`Here.\nsolution.py\n${block("old", "new = 1")}`,
		]);
		await assistant.ask(id, "Change it.");
		const files = { "solution.py": "new = 1\n" };
		const taken = { key: "a", n: 1, edit: 0, files };
		assistant.take(id, [
			{ ...taken, key: "b", edit: 1 },
			{ ...taken, key: "c", n: 2 },
			{ ...taken, key: "d", files: { "solution.py": "else" } },
			taken,
		]);
		// Sent again, because the answer to the first time got lost.
		assistant.take(id, [taken]);
		const accepts = () =>
			assistant.talk(id).events.filter((e) => e.type === "accept");
		expect(accepts()).toMatchObject([{ key: "a", n: 1, edit: 0, files }]);
		assistant.take(id, [{ ...taken, key: "e" }]);
		expect(accepts()).toHaveLength(2);
		attempts.finish(id);
		assistant.take(id, [{ ...taken, key: "f" }]);
		expect(accepts()).toHaveLength(2);
	});

	it("puts questions, changes and test runs in one line", async () => {
		const { attempts, assistant, id } = room([block("x", "y = 1")]);
		await attempts.run(id, { "solution.py": starter });
		await assistant.ask(id, "Help.");
		const files = { "solution.py": "y = 1\n" };
		assistant.take(id, [{ key: "a", n: 1, edit: 0, files }]);
		await attempts.run(id, files);
		attempts.finish(id);
		const events = timelineOf(attempts, assistant.talk(id).events, id);
		expect(events.map((e) => e.type)).toEqual([
			"start",
			"run",
			"prompt",
			"reply",
			"accept",
			"run",
			"end",
		]);
		expect(analyseAiUse(events)).toMatchObject({
			taken: 1,
			tested: 1,
			runs: 2,
		});
	});

	it("does not lose the attempt to a damaged log", async () => {
		const { state, attempts, assistant, id } = room();
		await assistant.ask(id, "One?");
		const file = join(state, "attempts", id, "assistant.json");
		expect(JSON.parse(readFileSync(file, "utf8")).events).toHaveLength(2);
		attempts.saveBeside(id, "assistant.json", "{");
		expect(() => assistant.talk(id)).toThrow("damaged");
	});
});

describe("the review of how it was used", () => {
	const grade = {
		dimensions: AI_RUBRIC.map(({ id }) => ({
			id,
			level: 3 as const,
			why: "You named the piece you wanted.",
			quotes: [
				{ prompt: 1, text: "add a limit for each customer" },
				{ prompt: 1, text: "I personally saved the whole company" },
			],
		})),
		next: "Say how you will check it.",
	};
	const events: AiEvent[] = [
		{
			type: "prompt",
			at: "2026-12-01T10:00:00.000Z",
			n: 1,
			text: "Please add a limit for each customer.",
			files: {},
		},
		{ type: "reply", at: "2026-12-01T10:00:09.000Z", n: 1, text: "Done." },
	];

	it("shows only what was really asked", () => {
		const r = aiReviewOf(events, grade, {
			model: "m",
			at: "2026-12-01T11:00:00.000Z",
		});
		expect(r.dimensions).toHaveLength(AI_RUBRIC.length);
		expect(r.dimensions[0]?.quotes).toEqual([
			{ prompt: 1, text: "add a limit for each customer" },
		]);
		expect(r.dropped).toBe(AI_RUBRIC.length);
		expect(r.dimensions[0]?.means).toBe(AI_RUBRIC[0].levels[2]);
		expect(parseAiReview(serializeAiReview(r))).toEqual(r);
		expect(() => parseAiReview("{}")).toThrow("damaged");
	});

	it("leaves out sentences that quote what nobody wrote", () => {
		const r = aiReviewOf(
			events,
			{
				dimensions: grade.dimensions.map((d) => ({
					...d,
					why: 'You were clear. You wrote "please build the whole thing now".',
				})),
				next: 'Ask less. Never say "I have no idea what this does" again.',
			},
			{ model: "m", at: "2026-12-01T11:00:00.000Z" },
		);
		expect(r.dimensions[0]?.why).toBe("You were clear.");
		expect(r.next).toBe("Ask less.");
	});

	it("tells Claude who wrote what, and how the tests went", () => {
		const at = "2026-12-01T10:00:00.000Z";
		const files = (text: string) => ({ "solution.py": text });
		const { happened, counted } = JSON.parse(
			aiReviewPrompt({
				title: "Cache",
				briefs: [],
				events: [
					{ type: "start", at, files: files("a = 1") },
					{ type: "prompt", at, n: 1, text: "Two?", files: files("a = 1") },
					{ type: "reply", at, n: 1, text: block("a = 1", "a = 2") },
					{ type: "prompt", at, n: 2, text: "Lost", files: files("a = 1") },
					// Applied after writing a line by hand.
					{
						type: "accept",
						at,
						key: "a",
						n: 1,
						edit: 0,
						files: files("a = 2\nmine = 3"),
					},
					{
						type: "run",
						at,
						level: 1,
						passed: 2,
						total: 5,
						files: files("a = 2\nmine = 3"),
					},
					{ type: "end", at, files: files("a = 2\nmine = 4") },
				],
			}),
		);
		expect(happened).toEqual([
			{ asks: 1, text: "Two?" },
			{ assistant: 1, answer: [{ change: 1, lines: "-a = 1\n+a = 2" }] },
			{ writes: "+mine = 3" },
			{ applies: "change 1 of answer 1" },
			{ tests: "level 1: 2 of 5 pass" },
			{ writes: "-mine = 3\n+mine = 4" },
		]);
		expect(counted).toMatchObject({ taken: 1, tested: 1, changed: 1 });
	});

	it("is made by Claude from the events and the counts", async () => {
		const r = await reviewAiUse(
			{ title: "Cache", briefs: ["Write a cache."], events },
			{ model: "m", bin: STUB },
		);
		expect(r.dimensions.map((d) => d.id)).toEqual(AI_RUBRIC.map((d) => d.id));
		expect(r.dimensions[0]?.quotes[0]?.text).toContain("Please add a limit");
	});
});

it("schedules a drill with an assistant apart from the same one alone", () => {
	const { attempts } = room();
	const at = "2026-12-01T10:00:00.000Z";
	const [drill] = DRILLS.filter((d) => d.id === "cache");
	const attempt = attempts.list()[0];
	if (!attempt || !drill) throw new Error("no attempt");
	const p = countAttempts(
		emptyProgress(),
		[{ ...attempt, finishedAt: at }],
		[drill],
	);
	expect(Object.keys(p.items)).toEqual(["assisted:cache"]);
	expect(p.items["assisted:cache"]).toMatchObject({
		kind: "assisted",
		title: drill.title,
	});
});
