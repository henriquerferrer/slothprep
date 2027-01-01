import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { type Attempts, openAttempts } from "./attempts";
import { loadDrills } from "./drills";

const DRILLS = loadDrills(
	fileURLToPath(new URL("../../../drills", import.meta.url)),
);
const drill = DRILLS.find((d) => d.id === "kv-store");
if (!drill) throw new Error("kv-store is missing");
const reference = readFileSync(
	join(drill.dir, "reference/solution.py"),
	"utf8",
);

let store: Attempts;
let state: string;
let now: Date;
beforeEach(() => {
	state = mkdtempSync(join(tmpdir(), "slothprep-state-"));
	now = new Date("2027-01-01T10:00:00Z");
	store = openAttempts(state, DRILLS, () => now);
});
const later = (minutes: number) => {
	now = new Date(now.getTime() + minutes * 60_000);
};

describe("attempts", () => {
	it("starts at level 1 with the starter file", () => {
		const a = store.start("kv-store");
		expect(a.level).toBe(1);
		expect(store.files(a.id)["solution.py"]).toContain("def simulate");
	});

	it("resumes the open attempt instead of starting a second", () => {
		expect(store.start("kv-store").id).toBe(store.start("kv-store").id);
	});

	it("closes an attempt left open long ago and starts a fresh one", () => {
		const old = store.start("kv-store");
		later(24 * 60);
		const fresh = store.start("kv-store");
		expect(fresh.id).not.toBe(old.id);
		expect(store.get(old.id)?.finishedAt).toBe(old.startedAt);
	});

	it("keeps a draft between visits", () => {
		const a = store.start("kv-store");
		store.save(a.id, { "solution.py": "# half done\n" });
		expect(store.files(a.id)["solution.py"]).toBe("# half done\n");
	});

	it("unlocks a level only when every case so far passes", async () => {
		const a = store.start("kv-store");
		const wrong = await store.run(a.id, {
			"solution.py": "def simulate(c):\n    return []\n",
		});
		expect(wrong.attempt.level).toBe(1);
		expect(wrong.attempt.runs).toHaveLength(1);
		later(10);
		const right = await store.run(a.id, { "solution.py": reference });
		expect(right.attempt.level).toBe(2);
		expect(right.attempt.passed).toEqual([{ level: 1, seconds: 600 }]);
	});

	it("keeps a snapshot of the code for every run", async () => {
		const a = store.start("kv-store");
		await store.run(a.id, {
			"solution.py": "def simulate(c):\n    return []\n",
		});
		await store.run(a.id, { "solution.py": reference });
		expect(store.snapshot(a.id, 1)["solution.py"]).toContain("return []");
		expect(store.snapshot(a.id, 2)["solution.py"]).toBe(reference);
	});

	it("finishes after the last level, and stays finished", async () => {
		const a = store.start("kv-store");
		for (let i = 0; i < 4; i++) {
			later(5);
			await store.run(a.id, { "solution.py": reference });
		}
		const done = store.get(a.id);
		expect(done?.finishedAt).toBe("2027-01-01T10:20:00.000Z");
		expect(done?.passed.map((p) => p.seconds)).toEqual([300, 300, 300, 300]);
		await expect(store.run(a.id, { "solution.py": "" })).rejects.toThrow(
			/finished/,
		);
		expect(store.start("kv-store").id).not.toBe(a.id);
	});

	it("counts an attempt nobody came back to, as of its last run", async () => {
		const a = store.start("kv-store");
		later(5);
		await store.run(a.id, { "solution.py": "x = 1\n" });
		expect(store.ended()).toEqual([]);
		later(24 * 60);
		expect(store.ended()).toMatchObject([
			{ id: a.id, finishedAt: "2027-01-01T10:05:00.000Z" },
		]);
		// Starting again closes it at the same moment.
		store.start("kv-store");
		expect(store.ended()).toMatchObject([
			{ id: a.id, finishedAt: "2027-01-01T10:05:00.000Z" },
		]);
	});

	it("does not move an old attempt to today when it is stopped late", async () => {
		const a = store.start("kv-store");
		later(5);
		await store.run(a.id, { "solution.py": "x = 1\n" });
		later(4 * 24 * 60);
		expect(store.finish(a.id).finishedAt).toBe("2027-01-01T10:05:00.000Z");
	});

	it("leaves out an attempt that was opened and never run", () => {
		store.finish(store.start("kv-store").id);
		expect(store.ended()).toEqual([]);
	});

	it("runs the tests of earlier levels again", async () => {
		const a = store.start("kv-store");
		await store.run(a.id, { "solution.py": reference });
		const { results } = await store.run(a.id, { "solution.py": reference });
		const count = (n: number) => drill?.levels[n]?.cases.length ?? 0;
		expect(results).toHaveLength(count(0) + count(1));
	});

	it("keeps an attempt stopped that ends while its tests run", async () => {
		const a = store.start("kv-store");
		const run = store.run(a.id, { "solution.py": reference });
		await expect(store.run(a.id, { "solution.py": "" })).rejects.toThrow(
			/already running/,
		);
		store.finish(a.id);
		const { attempt } = await run;
		expect(attempt.finishedAt).toBe("2027-01-01T10:00:00.000Z");
		expect(attempt.level).toBe(1);
		expect(store.get(a.id)?.finishedAt).not.toBeNull();
	});

	it("can be stopped early", () => {
		const a = store.start("kv-store");
		store.finish(a.id);
		expect(store.get(a.id)?.finishedAt).not.toBeNull();
	});

	it("refuses files the drill does not have and ids that are paths", async () => {
		const a = store.start("kv-store");
		await expect(store.run(a.id, { "../evil.py": "x" })).rejects.toThrow(
			/not part/,
		);
		expect(store.get("../../etc")).toBeNull();
		expect(() => store.files("../..")).toThrow();
	});

	it("ignores a save that arrives after a newer one", () => {
		const a = store.start("kv-store");
		const from = (seq: number) => ({ writer: "tab-a", seq, base: null });
		store.save(a.id, { "solution.py": "# new\n" }, from(2));
		store.save(a.id, { "solution.py": "# old\n" }, from(1));
		expect(store.files(a.id)["solution.py"]).toBe("# new\n");
	});

	it("refuses code from a tab that has not seen the newest", async () => {
		const a = store.start("kv-store");
		store.save(
			a.id,
			{ "solution.py": "# a\n" },
			{ writer: "tab-a", seq: 1, base: null },
		);
		const old = { writer: "tab-b", seq: 1, base: null };
		expect(() => store.save(a.id, { "solution.py": "# b\n" }, old)).toThrow(
			/another tab/,
		);
		await expect(
			store.run(a.id, { "solution.py": "# b\n" }, old),
		).rejects.toThrow(/another tab/);
		expect(store.files(a.id)["solution.py"]).toBe("# a\n");

		// A tab opened after that save carries on from it.
		const base = store.get(a.id)?.draft ?? null;
		store.save(
			a.id,
			{ "solution.py": "# c\n" },
			{ writer: "tab-c", seq: 1, base },
		);
		expect(store.files(a.id)["solution.py"]).toBe("# c\n");
	});

	it("knows which attempt can be continued", () => {
		const a = store.start("kv-store");
		expect(store.current("kv-store")?.id).toBe(a.id);
		later(24 * 60);
		expect(store.current("kv-store")).toBeNull();
	});

	it("skips a damaged attempt record instead of failing", () => {
		const a = store.start("kv-store");
		writeFileSync(join(state, "attempts", a.id, "attempt.json"), "{");
		expect(store.list()).toEqual([]);
	});
});
