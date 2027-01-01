import { describe, expect, it, vi } from "vitest";
import type { Attempt } from "./attempts";
import { daysBetween, localDate } from "./dates";
import {
	attemptResult,
	countAttempts,
	dueItems,
	emptyProgress,
	isGone,
	parseProgress,
	problemKey,
	rateDrill,
	rateProblem,
	record,
	schedule,
	withdraw,
} from "./schedule";

const at = "2027-01-01T10:00:00.000Z";
const now = new Date(at);
const levels = [
	{ title: "One", minutes: 10 },
	{ title: "Two", minutes: 20 },
	{ title: "Three", minutes: 30 },
];
const attempt = (seconds: number[], over: Partial<Attempt> = {}): Attempt => ({
	id: "kv-20270101100000",
	drillId: "kv",
	startedAt: at,
	draft: null,
	finishedAt: at,
	level: Math.min(3, seconds.length + 1),
	levelStartedAt: at,
	passed: seconds.map((s, i) => ({ level: i + 1, seconds: s })),
	runs: [{ n: 1, at, level: 1, passed: 1, total: 1 }],
	...over,
});

describe("rateDrill", () => {
	const rate = (seconds: number[], poor = false) =>
		rateDrill(attemptResult(attempt(seconds), levels), { poor });

	it("follows the result", () => {
		expect(rate([600, 1200, 1800])).toBe("easy");
		expect(rate([601, 1200, 1800])).toBe("good");
		expect(rate([60, 60])).toBe("hard");
		expect(rate([60])).toBe("again");
		expect(rate([])).toBe("again");
	});

	it("does not trip over a clock that was set back", () => {
		const result = attemptResult(attempt([-40, 1200]), levels);
		expect(result.levels[0]?.seconds).toBe(0);
		expect(result.seconds).toBe(1200);
	});

	it("drops one step when the review found a poor dimension", () => {
		expect(rate([600, 1200, 1800], true)).toBe("good");
		expect(rate([601, 1200, 1800], true)).toBe("hard");
		expect(rate([60, 60], true)).toBe("again");
		expect(rate([], true)).toBe("again");
	});
});

describe("countAttempts", () => {
	const drills = [{ id: "kv", title: "Store", levels }];
	const ended = (over: Partial<Attempt> = {}) => ({
		...attempt([600], over),
		finishedAt: over.finishedAt ?? at,
	});

	it("counts each once, and again when it went on after all", () => {
		const once = countAttempts(emptyProgress(), [ended()], drills);
		expect(once.items["drill:kv"]?.history).toMatchObject([
			{ at, rating: "again" },
		]);
		expect(countAttempts(once, [ended()], drills)).toBe(once);
		// It was counted as left behind, and then finished in a tab still open.
		const later = "2027-01-03T10:00:00.000Z";
		const more = {
			...attempt([600, 1200, 1800], { finishedAt: later }),
			finishedAt: later,
		};
		const p = countAttempts(once, [more], drills);
		expect(p.items["drill:kv"]?.history).toMatchObject([
			{ at: later, rating: "easy" },
		]);
	});
});

describe("a poor review", () => {
	it("lowers the rating by one step, once, and back when it is made again", () => {
		const drills = [{ id: "kv", title: "Store", levels }];
		const done = [{ ...attempt([600, 1200, 1800]), finishedAt: at }];
		const rating = (p: ReturnType<typeof emptyProgress>) =>
			p.items["drill:kv"]?.history.map((h) => h.rating);
		const before = countAttempts(emptyProgress(), done, drills);
		expect(rating(before)).toEqual(["easy"]);
		const poor = countAttempts(before, done, drills, () => true);
		expect(rating(poor)).toEqual(["good"]);
		expect(countAttempts(poor, done, drills, () => true)).toBe(poor);
		expect(rating(countAttempts(poor, done, drills, () => false))).toEqual([
			"easy",
		]);
		// A review that cannot be read right now changes nothing.
		expect(countAttempts(poor, done, drills, () => null)).toBe(poor);
	});
});

describe("problemKey", () => {
	const log = (p: ReturnType<typeof emptyProgress>, title: string) =>
		record(
			p,
			{ key: problemKey(p, title), kind: "problem", title },
			{ ref: title, at, rating: "good", seconds: 60 },
		);

	it("keeps names apart that differ only in punctuation", () => {
		const p = ["C++ basics", "C# basics", "c++  Basics", "配列", "++"].reduce(
			log,
			emptyProgress(),
		);
		expect(Object.values(p.items).map((i) => i.history.length)).toEqual([
			2, 1, 1, 1,
		]);
	});

	it("keeps one problem together when it is spelled a little differently", () => {
		const p = ["Two Sum", "two-sum", "Two Sum.", "1. Two Sum"].reduce(
			log,
			emptyProgress(),
		);
		expect(Object.keys(p.items)).toEqual([
			"problem:two-sum",
			"problem:1-two-sum",
		]);
	});
});

describe("rateProblem", () => {
	it("needs an unaided solution in time for good or better", () => {
		const rate = (solved: "alone" | "hint" | "no", minutes: number) =>
			rateProblem({ solved, seconds: minutes * 60, limit: 25 * 60 });
		expect(rate("alone", 12)).toBe("easy");
		expect(rate("alone", 25)).toBe("good");
		expect(rate("alone", 26)).toBe("hard");
		expect(rate("hint", 10)).toBe("hard");
		expect(rate("no", 25)).toBe("again");
	});
});

describe("record", () => {
	const entry = {
		ref: "a1",
		at,
		rating: "good" as const,
		seconds: 60,
		limit: 120,
	};
	const item = { key: "drill:kv", kind: "drill" as const, title: "KV" };

	it("schedules good work further away than poor work", () => {
		const due = (rating: "again" | "hard" | "good" | "easy") =>
			record(emptyProgress(), item, { ...entry, rating }).items["drill:kv"]
				?.card.due ?? "";
		const days = (["again", "hard", "good", "easy"] as const).map(
			(r) => (Date.parse(due(r)) - now.getTime()) / 86_400_000,
		);
		expect(days[0]).toBeGreaterThanOrEqual(1);
		expect(days[0]).toBeLessThanOrEqual(3);
		expect(days).toEqual([...days].sort((a, b) => a - b));
		expect(new Set(days).size).toBeGreaterThan(2);
	});

	it("never waits longer than six weeks", () => {
		let p = emptyProgress();
		let when = now;
		for (let i = 0; i < 12; i++) {
			p = record(p, item, {
				...entry,
				ref: `a${i}`,
				at: when.toISOString(),
				rating: "easy",
			});
			const due = new Date(p.items["drill:kv"]?.card.due ?? "");
			expect(due.getTime() - when.getTime()).toBeLessThanOrEqual(
				42 * 86_400_000,
			);
			when = due;
		}
	});

	it("counts one result once", () => {
		const once = record(emptyProgress(), item, entry);
		expect(record(once, item, entry)).toEqual(once);
	});

	it("does not change the progress it is given", () => {
		const p = emptyProgress();
		record(p, item, entry);
		expect(p).toEqual(emptyProgress());
	});

	it("survives being written and read", () => {
		const p = record(emptyProgress(), item, entry);
		expect(parseProgress(JSON.stringify(p))).toEqual(p);
	});

	it("keeps fields it does not know", () => {
		const text = JSON.stringify({ version: 1, items: {}, later: { a: 1 } });
		expect(parseProgress(text)).toMatchObject({ later: { a: 1 } });
	});

	it("rejects a damaged file without quoting it", () => {
		for (const text of ["{ private", "[]", '{"version":2,"items":{}}']) {
			expect(() => parseProgress(text)).toThrow(/progress\.json/);
			expect(() => parseProgress(text)).not.toThrow(/private/);
		}
	});
});

describe("days", () => {
	const item = { key: "drill:kv", kind: "drill" as const, title: "KV" };
	const local = (text: string) => new Date(text).toISOString();
	const after = (...times: string[]) =>
		times.reduce(
			(p, t, i) =>
				record(p, item, {
					ref: `${i}`,
					at: local(t),
					rating: "good",
					seconds: 1,
				}),
			emptyProgress(),
		);
	const gap = (...times: string[]) =>
		daysBetween(
			localDate(new Date(times.at(-1) ?? "")),
			schedule(after(...times))[0]?.due ?? "",
		);

	it("go by the calendar here, whatever the hour", () => {
		for (const zone of ["America/Los_Angeles", "Europe/Madrid", "UTC"]) {
			vi.stubEnv("TZ", zone);
			for (const [a, b] of [
				["2027-01-04T15:00", "2027-01-05T15:00"],
				["2027-01-04T16:30", "2027-01-05T15:30"],
				["2027-01-04T23:50", "2027-01-05T00:10"],
			] as const) {
				expect(gap(a, b)).toBe(gap("2027-01-04T12:00", "2027-01-05T12:00"));
			}
			expect(gap("2027-01-04T00:30", "2027-01-04T02:10")).toBe(
				gap("2027-01-04T12:00", "2027-01-04T12:10"),
			);
			// Across both clock changes.
			expect(gap("2027-03-20T23:30")).toBe(gap("2027-01-04T12:00"));
			expect(gap("2027-10-26T00:30")).toBe(gap("2027-01-04T12:00"));
		}
		vi.unstubAllEnvs();
	});

	it("put a result that turns up late where it belongs", () => {
		const late = after("2027-01-10T12:00", "2027-01-04T12:00");
		const inOrder = after("2027-01-04T12:00", "2027-01-10T12:00");
		expect(late.items["drill:kv"]?.card).toEqual(
			inOrder.items["drill:kv"]?.card,
		);
		expect(late.items["drill:kv"]?.history.map((h) => h.at)).toEqual(
			inOrder.items["drill:kv"]?.history.map((h) => h.at),
		);
	});
});

describe("withdraw", () => {
	it("takes a result back as if it had never been there", () => {
		const a = { key: "problem:a", kind: "problem" as const, title: "A" };
		const b = { key: "problem:b", kind: "problem" as const, title: "B" };
		const result = (ref: string, day: string) => ({
			ref,
			at: `2027-01-${day}T12:00:00.000Z`,
			rating: "good" as const,
			seconds: 60,
		});
		const one = record(emptyProgress(), a, result("1", "01"));
		const two = record(one, a, result("2", "05"));
		expect(withdraw(two, "2")).toEqual(one);
		expect(withdraw(record(one, b, result("3", "02")), "3")).toEqual(one);
		expect(withdraw(one, "nothing")).toBe(one);
	});
});

describe("a file from a newer slothprep", () => {
	it("is not called damaged", () => {
		expect(() => parseProgress('{"version":2,"items":[]}')).toThrow(
			/newer slothprep/,
		);
	});
});

describe("dueItems", () => {
	it("lists what is due by the end of the day, longest overdue first", () => {
		let p = emptyProgress();
		for (const [key, day] of [
			["drill:b", "2026-12-20"],
			["drill:a", "2026-12-10"],
			["drill:c", "2027-01-01"],
		] as const) {
			p = record(
				p,
				{ key, kind: "drill", title: key },
				{ ref: key, at: `${day}T10:00:00.000Z`, rating: "again", seconds: 1 },
			);
		}
		expect(dueItems(p, "2027-01-01").map((d) => d.key)).toEqual([
			"drill:a",
			"drill:b",
		]);
	});
});

it("knows when what was practised is not there any more", () => {
	const there = { stories: ["a"], decks: ["d"] };
	expect(isGone({ key: "story:a", kind: "story" }, there)).toBe(false);
	expect(isGone({ key: "story:b", kind: "story" }, there)).toBe(true);
	expect(isGone({ key: "talk:d", kind: "talk" }, there)).toBe(false);
	expect(isGone({ key: "talk:e", kind: "talk" }, there)).toBe(true);
	expect(isGone({ key: "drill:x", kind: "drill" }, there)).toBe(false);
	// When they cannot be read, nobody knows.
	expect(
		isGone({ key: "talk:e", kind: "talk" }, { ...there, decks: null }),
	).toBe(false);
});
