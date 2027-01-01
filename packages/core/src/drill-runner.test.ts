import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { type Case, runCases } from "./drill-runner";
import { parseExact } from "./exact-json";

const HARNESS = fileURLToPath(
	new URL("../../../drills/harness.py", import.meta.url),
);
const alive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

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

	it("shows what was printed before a sample was stopped or ended itself", async () => {
		for (const end of ["while True: pass", "import os; os._exit(1)"]) {
			const [r] = await runCases(
				workDir(`def simulate(c):\n    print('got here')\n    ${end}\n`),
				[add],
			);
			expect(r?.status).not.toBe("passed");
			expect(r?.printed).toBe("got here\n");
		}
	});

	it("keeps lines whole when threads print at once", async () => {
		const [r] = await runCases(
			workDir(`import threading
def simulate(c):
    def work(n):
        for step in range(50):
            print("worker", n, "step", step)
    ts = [threading.Thread(target=work, args=(n,)) for n in range(4)]
    for t in ts: t.start()
    for t in ts: t.join()
    return [a + b for _, a, b in c]
`),
			[add],
		);
		const lines = r?.printed?.trimEnd().split("\n") ?? [];
		expect(lines).toHaveLength(200);
		for (const l of lines) expect(l).toMatch(/^worker \d step \d+$/);
	});

	it("gives a timed case a second try, alone, when the computer was busy", async () => {
		const slowOnce = `import os, time
def simulate(c):
    first = not os.path.exists("seen")
    open("seen", "w").close()
    if first: time.sleep(5)
    return [a + b for _, a, b in c]
`;
		const timed = { ...add, seconds: 0.8 };
		expect((await runCases(workDir(slowOnce), [timed]))[0]?.status).toBe(
			"passed",
		);
		expect(
			(
				await runCases(workDir("def simulate(c):\n    while True: pass\n"), [
					timed,
				])
			)[0]?.status,
		).toBe("timeout");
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

	it("passes a solution that leaves a process behind", async () => {
		const solution = (how: string) =>
			`import subprocess\ndef simulate(commands):\n    subprocess.Popen(['sleep', '20']${how})\n    return [c[1] + c[2] for c in commands]\n`;
		const started = Date.now();
		const r = await Promise.all(
			["", ", start_new_session=True"].map((how) =>
				runCases(workDir(solution(how)), [add]),
			),
		);
		expect(r.flat().map((c) => c.status)).toEqual(["passed", "passed"]);
		expect(Date.now() - started).toBeLessThan(1900);
	});

	it("stops a solution whose server is gone", async () => {
		const dir = workDir(
			"import os\ndef simulate(c):\n    open('pid', 'w').write(str(os.getpid()))\n    while True: pass\n",
		);
		// A server that is killed while the tests run.
		const server = spawn(process.execPath, [
			"--input-type=module",
			"-e",
			`import { spawn } from "node:child_process";
			const c = spawn("python3", ["-I", ${JSON.stringify(HARNESS)}, ${JSON.stringify(dir)}, "sample", "1"], { cwd: ${JSON.stringify(dir)}, detached: true, stdio: ["pipe", "ignore", "ignore", "pipe"] });
			c.stdin.end("[[1]]");`,
		]);
		const pid = await vi.waitFor(() => {
			const text = readFileSync(join(dir, "pid"), "utf8");
			expect(text).not.toBe("");
			return Number(text);
		}, 5000);
		server.kill("SIGKILL");
		expect(alive(pid)).toBe(true);
		await vi.waitFor(() => expect(alive(pid)).toBe(false), {
			timeout: 5000,
			interval: 100,
		});
	}, 15_000);

	it("keeps 1, 1.0 and large whole numbers apart where a case asks for it", async () => {
		const [exact] = parseExact(
			'[{"name":"n","sample":true,"exact":true,"commands":[["x",1.0],["x",1180591620717411303424],["x",1]],"expected":[1.0,1180591620717411303424,1]}]',
		) as Case[];
		if (!exact) throw new Error("no case");
		const status = async (code: string, c: Case = exact) =>
			(await runCases(workDir(`def simulate(cs):\n    ${code}\n`), [c]))[0];
		expect((await status("return [c[1] for c in cs]"))?.status).toBe("passed");
		expect((await status("return [1, 2**70, 1]"))?.detail).toMatchObject({
			index: 0,
			got: 1,
		});
		expect((await status("return [1.0, float(2**70), 1]"))?.detail?.index).toBe(
			1,
		);
		// Elsewhere 1.0 is as good as 1, but a wrong large number is still wrong.
		const loose = { ...exact, exact: false };
		expect((await status("return [1, 2**70, 1.0]", loose))?.status).toBe(
			"passed",
		);
		expect((await status("return [1, 2**70 + 1, 1]", loose))?.status).toBe(
			"wrong",
		);
	});

	it("says how many results are missing", async () => {
		const r = await runCases(workDir("def simulate(c):\n    return []\n"), [
			add,
		]);
		expect(r[0]).toMatchObject({ status: "wrong", returned: 0 });
	});

	it("says so when a result is not a finite number or not plain data", async () => {
		const error = async (value: string) =>
			(
				await runCases(workDir(`def simulate(c):\n    return [${value}]\n`), [
					hidden,
				])
			)[0]?.error;
		expect(await error("float('nan')")).toContain("nan or inf");
		expect(await error("float('inf')")).toContain("nan or inf");
		expect(await error("{1, 2}")).toContain("plain data");
	});

	it("explains when Python is not installed", async () => {
		await expect(
			runCases(workDir(ADDER), [add], { python: "/nope/python3" }),
		).rejects.toThrow(/Python 3/);
	});
});
