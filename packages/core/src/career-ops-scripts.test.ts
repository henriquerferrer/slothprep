import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, it } from "vitest";
import { bestStory, storyFigures, weekDigest } from "./career-ops-scripts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "slothprep-scripts-"));
	cpSync(at("../../../fixtures/career-ops"), root, { recursive: true });
	cpSync(at("../test-support/career-ops-scripts"), root, { recursive: true });
});
const bad = (script: string, code: string) =>
	writeFileSync(join(root, script), code);

it("says which figures of a story the CV does not have", async () => {
	expect(await storyFigures(root, "Saying no to the rewrite")).toEqual([
		{ claim: "60%", state: "unverified" },
	]);
	expect(await storyFigures(root, "The queue that ate Tuesday")).toEqual([
		{ claim: "0.5%", state: "backed" },
	]);
	expect(await storyFigures(root, "No such story")).toEqual([]);
});

it("names the best story for a question, or none", async () => {
	expect(await bestStory(root, "Tell me about a conflict")).toBe(
		"Saying no to the rewrite",
	);
	expect(await bestStory(root, "What do you cook?")).toBeNull();
	// A question is never an option of the script.
	expect(await bestStory(root, "--list")).toBeNull();
});

it("sums up a week", async () => {
	expect(await weekDigest(root)).toEqual({
		from: "2026-12-14",
		to: "2026-12-20",
		sessions: 2,
		recurring: [{ tag: "conflict", count: 2 }],
		gaps: [
			{
				company: "Northwind Robotics",
				questions: ["How do you know that no parcel update got lost?"],
			},
		],
	});
});

it("does without a script that is missing, broken, slow or changed", async () => {
	rmSync(join(root, "story-provenance-check.mjs"));
	expect(await storyFigures(root, "Saying no to the rewrite")).toBeNull();
	bad("match-star.mjs", "process.exit(1)");
	expect(await bestStory(root, "A conflict")).toBeNull();
	bad("weekly-digest.mjs", "console.log(JSON.stringify({ other: 1 }))");
	expect(await weekDigest(root)).toBeNull();
	// Nor does it wait for one that does not want to stop.
	bad(
		"weekly-digest.mjs",
		"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)",
	);
	expect(await weekDigest(root, { timeoutMs: 300 })).toBeNull();
});

it("does not pass on secrets of this process", async () => {
	process.env.SLOTHPREP_TEST_SECRET = "x";
	bad(
		"weekly-digest.mjs",
		"if (process.env.SLOTHPREP_TEST_SECRET) process.exit(1); process.stdout.write(JSON.stringify({ metadata: { range: { from: 'a', to: 'b' }, sessionsInRange: 0 }, recurringCompetencies: [], recurringGaps: [] }))",
	);
	expect(await weekDigest(root)).toMatchObject({ sessions: 0 });
	delete process.env.SLOTHPREP_TEST_SECRET;
});

it("gives a question to the script as words, never as an option", async () => {
	bad(
		"match-star.mjs",
		"console.log('Match 1 of 1 (score: 3)\\n— ' + JSON.stringify(process.argv.slice(2)))",
	);
	expect(await bestStory(root, "--all Why -x us?")).toBe('["all Why x us?"]');
	expect(await bestStory(root, "Why\0 us?")).toBe('["Why us?"]');
});

it("shows open gaps as plain questions, each once", async () => {
	const gaps = ["🔴 too vague", "- 🔴 too vague", "**Q:** 🔴 Why us? — slow"];
	const d = {
		metadata: { range: { from: "a", to: "b" }, sessionsInRange: 1 },
		recurringCompetencies: [],
		recurringGaps: [{ company: "practice", gaps }],
	};
	bad("weekly-digest.mjs", `console.log(${JSON.stringify(JSON.stringify(d))})`);
	expect((await weekDigest(root))?.gaps).toEqual([
		{ company: "practice", questions: ["too vague", "Why us?"] },
	]);
});
