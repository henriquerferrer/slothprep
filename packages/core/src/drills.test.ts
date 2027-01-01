import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runCases } from "./drill-runner";
import { casesUpTo, loadDrills, publicDrill } from "./drills";

const DRILLS = fileURLToPath(new URL("../../../drills", import.meta.url));
const drills = loadDrills(DRILLS);

describe("bundled drills", () => {
	it("has the staged builds worth practising", () => {
		expect(drills.length).toBeGreaterThanOrEqual(10);
	});

	it("has expected outputs that match the reference solutions", () => {
		execFileSync("python3", ["-I", join(DRILLS, "generate.py"), "--check"]);
	}, 60_000);

	describe.each(drills.map((d) => [d.id, d] as const))("%s", (_id, drill) => {
		const run = (folders: string[]) => {
			const dir = mkdtempSync(join(tmpdir(), "slothprep-drill-"));
			for (const f of folders) {
				cpSync(join(drill.dir, f), dir, { recursive: true });
			}
			return runCases(dir, casesUpTo(drill, drill.levels.length));
		};
		const support = drill.support.length > 0 ? ["support"] : [];

		it("is passed by its reference solution", async () => {
			const r = await run([...support, "starter", "reference"]);
			expect(r.filter((c) => c.status !== "passed")).toEqual([]);
		}, 60_000);

		it("is not passed by the starter at any level", async () => {
			const r = await run([...support, "starter"]);
			let from = 0;
			for (const level of drill.levels) {
				const cases = r.slice(from, from + level.cases.length);
				from += level.cases.length;
				expect(cases.some((c) => c.status !== "passed")).toBe(true);
			}
		}, 60_000);

		it("shows a sample at every level and hides the rest", () => {
			for (const level of drill.levels) {
				expect(level.cases.some((c) => c.sample)).toBe(true);
				expect(level.cases.some((c) => !c.sample)).toBe(true);
			}
			const sent = JSON.stringify(publicDrill(drill, drill.levels.length));
			for (const c of drill.levels.flatMap((l) => l.cases)) {
				if (!c.sample) expect(sent).not.toContain(JSON.stringify(c.commands));
			}
		});
	});

	it("keeps the briefs of locked levels on the server", () => {
		const d = drills[0];
		if (!d) throw new Error("no drills");
		const seen = publicDrill(d, 1);
		expect(seen.levels[0]?.brief).not.toBeNull();
		expect(seen.levels[1]?.brief).toBeNull();
		expect(seen.levels[1]?.samples).toEqual([]);
	});
});
