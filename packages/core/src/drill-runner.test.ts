import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Case, runCases } from "./drill-runner";

function workDir(solution: string, extra: Record<string, string> = {}) {
	const dir = mkdtempSync(join(tmpdir(), "slothprep-drill-"));
	writeFileSync(join(dir, "solution.py"), solution);
	for (const [f, text] of Object.entries(extra))
		writeFileSync(join(dir, f), text);
	return dir;
}
const add: Case = {
	name: "adds",
	sample: true,
	commands: [
		["add", 1, 2],
		["add", 2, 2],
	],
	expected: [3, 4],
};
const hidden: Case = { ...add, name: "adds again", sample: false };
const ADDER =
	"def simulate(commands):\n    return [c[1] + c[2] for c in commands]\n";

describe("runCases", () => {
	it("passes a right solution", async () => {
		const r = await runCases(workDir(ADDER), [add, hidden]);
		expect(r.map((c) => c.status)).toEqual(["passed", "passed"]);
	});

	it("shows the first difference for a sample, only the name for a hidden case", async () => {
		const r = await runCases(
			workDir("def simulate(commands):\n    return [3, 5]\n"),
			[add, hidden],
		);
		expect(r[0]).toEqual({
			name: "adds",
			sample: true,
			status: "wrong",
			detail: { index: 1, command: ["add", 2, 2], expected: 4, got: 5 },
		});
		expect(r[1]).toEqual({
			name: "adds again",
			sample: false,
			status: "wrong",
		});
	});

	it("reports a result of the wrong length", async () => {
		const r = await runCases(workDir("def simulate(c):\n    return [3]\n"), [
			add,
		]);
		expect(r[0]).toMatchObject({
			status: "wrong",
			detail: { index: 1, got: null },
		});
	});

	it("tells True from 1", async () => {
		const c: Case = {
			name: "t",
			sample: true,
			commands: [["x"]],
			expected: [true],
		};
		const r = await runCases(workDir("def simulate(c):\n    return [1]\n"), [
			c,
		]);
		expect(r[0]?.status).toBe("wrong");
	});

	it("kills an infinite loop, and any process it started, at the time limit", async () => {
		const started = Date.now();
		const r = await runCases(
			workDir(
				"import subprocess\ndef simulate(c):\n    subprocess.Popen(['sleep', '30'])\n    while True: pass\n",
			),
			[{ ...add, seconds: 0.5 }],
		);
		expect(r[0]?.status).toBe("timeout");
		expect(Date.now() - started).toBeLessThan(4000);
	});

	it("reports a crash by line in the user's own file", async () => {
		const dir = workDir(
			"import helper\ndef simulate(commands):\n    return helper.go()\n",
			{ "helper.py": "def go():\n    return {}['missing']\n" },
		);
		const [sample, secret] = await runCases(dir, [add, hidden]);
		expect(sample).toMatchObject({ status: "crashed" });
		expect(sample?.error).toContain("solution.py, line 3, in simulate");
		expect(sample?.error).toContain("helper.py, line 2, in go");
		expect(sample?.error).toContain("KeyError: 'missing'");
		expect(sample?.error).not.toContain(dir);
		expect(sample?.error).not.toContain("harness");
		expect(secret?.error).toContain("helper.py, line 2, in go");
		expect(secret?.error).not.toContain("missing");
	});

	it("reports syntax errors, a missing simulate and an early exit", async () => {
		const status = async (code: string) =>
			(await runCases(workDir(code), [add]))[0];
		expect((await status("def simulate(:\n"))?.error).toContain("SyntaxError");
		expect((await status("x = 1\n"))?.error).toContain("simulate");
		expect(
			await status("import os\ndef simulate(c): os._exit(0)\n"),
		).toMatchObject({
			status: "crashed",
		});
		expect(
			await status("def simulate(c): return [object(), 4]\n"),
		).toMatchObject({ status: "crashed" });
	});

	it("keeps printed output for samples and survives a flood of it", async () => {
		const r = await runCases(
			workDir(
				`${ADDER.replace("    return", "    print('x' * 5_000_000)\n    return")}`,
			),
			[add, hidden],
		);
		expect(r[0]?.status).toBe("passed");
		expect(r[0]?.printed?.length).toBeLessThan(20_000);
		expect(r[1]?.printed).toBeUndefined();
	});

	it("does not hand the server's environment to the solution", async () => {
		process.env.SLOTHPREP_SECRET = "s";
		const c: Case = {
			name: "env",
			sample: true,
			commands: [["x"]],
			expected: [false],
		};
		const r = await runCases(
			workDir(
				"import os\ndef simulate(c):\n    return ['SLOTHPREP_SECRET' in os.environ]\n",
			),
			[c],
		);
		expect(r[0]?.status).toBe("passed");
	});

	it("lets a solution use a process pool", async () => {
		const r = await runCases(
			workDir(
				"from concurrent.futures import ProcessPoolExecutor\ndef double(n):\n    return n * 2\ndef simulate(c):\n    with ProcessPoolExecutor(2) as pool:\n        return list(pool.map(double, [1, 2]))\n",
			),
			[
				{
					name: "pool",
					sample: true,
					seconds: 10,
					commands: [["x"], ["x"]],
					expected: [2, 4],
				},
			],
		);
		expect(r[0]).toMatchObject({ status: "passed" });
	}, 15_000);

	it("explains when Python is not installed", async () => {
		await expect(
			runCases(workDir(ADDER), [add], { python: "/nope/python3" }),
		).rejects.toThrow(/Python 3/);
	});
});
