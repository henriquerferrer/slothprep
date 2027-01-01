import { describe, expect, it, vi } from "vitest";
import type { Attempt } from "./attempts";
import { daysBetween, localDate } from "./dates";
import {
	attemptResult,
	dueItems,
	emptyProgress,
	parseProgress,
	rateDrill,
	rateProblem,
	record,
	schedule,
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

	it("drops one step when the review found a poor dimension", () => {
		expect(rate([600, 1200, 1800], true)).toBe("good");
		expect(rate([601, 1200, 1800], true)).toBe("hard");
		expect(rate([60, 60], true)).toBe("again");
		expect(rate([], true)).toBe("again");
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

	it("accept a result older than the last one", () => {
		const p = after("2027-01-10T12:00", "2027-01-04T12:00");
		expect(p.items["drill:kv"]?.history).toHaveLength(2);
		expect(schedule(p)[0]?.due.localeCompare("2027-01-10")).toBe(1);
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
