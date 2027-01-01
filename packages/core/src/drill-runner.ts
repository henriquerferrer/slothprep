import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { parseExact, sameValue } from "./exact-json";

// Runs a user's Python solution against command rows. Each case gets its own
// process, so a crash, a hang or leftover state in one cannot affect another.

const CommandSchema = z.array(z.json()).min(1);

export const CaseSchema = z.object({
	name: z.string().min(1),
	/** A sample is shown in full. Of a hidden case, only the name is shown. */
	sample: z.boolean(),
	/** Time limit, for cases that are about being fast enough. */
	seconds: z.number().positive().max(30).optional(),
	/** For cases about types: 1.0 is then not accepted for 1. */
	exact: z.boolean().optional(),
	commands: z.array(CommandSchema).min(1),
	expected: z.array(z.json()),
});
export type Case = z.infer<typeof CaseSchema>;

export const CaseResultSchema = z.object({
	name: z.string(),
	sample: z.boolean(),
	status: z.enum(["passed", "wrong", "timeout", "crashed"]),
	detail: z
		.object({
			index: z.number().int(),
			command: z.json(),
			expected: z.json(),
			got: z.json(),
		})
		.optional(),
	/** How many results came back, when that is not one per command. */
	returned: z.number().int().optional(),
	error: z.string().optional(),
	printed: z.string().optional(),
});
export type CaseResult = z.infer<typeof CaseResultSchema>;

const DEFAULT_SECONDS = 2;
const MAX_PRINTED = 10_000;
const MAX_RESULT = 5_000_000;

export class PythonMissingError extends Error {
	override name = "PythonMissingError";
	constructor() {
		super(
			"Python 3 was not found. Install it, or set SLOTHPREP_PYTHON to its path.",
		);
	}
}

export async function runCases(
	workDir: string,
	cases: readonly Case[],
	opts: { python?: string; harness?: string } = {},
): Promise<CaseResult[]> {
	const results: CaseResult[] = new Array(cases.length);
	let next = 0;
	const worker = async () => {
		while (next < cases.length) {
			const i = next++;
			const c = cases[i];
			if (c) results[i] = await runCase(workDir, c, opts);
		}
	};
	const width = Math.min(4, availableParallelism(), cases.length);
	await Promise.all(Array.from({ length: width }, worker));
	// A case about speed that ran out of time gets the computer to itself once.
	// When that does not help, the solution is slow and the others are too.
	for (const [i, c] of cases.entries()) {
		if (!c.seconds || results[i]?.status !== "timeout") continue;
		const again = await runCase(workDir, c, opts);
		if (again.status === "timeout") break;
		results[i] = again;
	}
	return results;
}

function runCase(
	workDir: string,
	c: Case,
	opts: { python?: string; harness?: string },
): Promise<CaseResult> {
	const python = opts.python ?? (process.env.SLOTHPREP_PYTHON || "python3");
	const harness =
		opts.harness ?? join(import.meta.dirname, "../../../drills/harness.py");
	const base = { name: c.name, sample: c.sample };
	const seconds = c.seconds ?? DEFAULT_SECONDS;

	return new Promise((resolve, reject) => {
		const child = spawn(
			python,
			// Unbuffered, so what was printed is there when it has to be stopped.
			[
				"-I",
				"-u",
				harness,
				workDir,
				c.sample ? "sample" : "hidden",
				String(seconds),
			],
			{
				cwd: workDir,
				// Its own process group, so children it starts can be stopped too.
				detached: true,
				env: {
					PATH: process.env.PATH,
					HOME: process.env.HOME,
					LANG: "en_US.UTF-8",
				},
				stdio: ["pipe", "pipe", "pipe", "pipe"],
			},
		);
		let printed = "";
		let result = "";
		let timedOut = false;
		const stop = () => {
			try {
				if (child.pid) process.kill(-child.pid, "SIGKILL");
			} catch {
				// Already gone.
			}
		};
		const timer = setTimeout(() => {
			timedOut = true;
			stop();
		}, seconds * 1000);
		const keep = (chunk: Buffer) => {
			if (printed.length < MAX_PRINTED) {
				printed = (printed + chunk.toString("utf8")).slice(0, MAX_PRINTED);
			}
		};
		child.stdout?.on("data", keep);
		child.stderr?.on("data", keep);
		child.stdio[3]?.on("data", (chunk: Buffer) => {
			result += chunk.toString("utf8");
			if (result.length > MAX_RESULT) stop();
		});
		child.stdin?.on("error", () => {});
		child.stdin?.end(JSON.stringify(c.commands));

		child.on("error", () => {
			clearTimeout(timer);
			reject(new PythonMissingError());
		});
		// Done when the solution is done. Something it started may live on and
		// hold the pipes open, so they are not waited for very long.
		child.on("exit", () => {
			clearTimeout(timer);
			stop();
			const wait = setTimeout(() => {
				for (const pipe of child.stdio) pipe?.destroy();
				settle();
			}, 300);
			child.on("close", () => {
				clearTimeout(wait);
				settle();
			});
		});
		const settle = () => {
			const shown = c.sample && printed ? { ...base, printed } : base;
			if (timedOut) return resolve({ ...shown, status: "timeout" });
			let reply: { got?: unknown[]; crash?: string };
			try {
				reply = parseExact(result) as typeof reply;
			} catch {
				return resolve({
					...shown,
					status: "crashed",
					error: "The program ended before it returned a result.",
				});
			}
			if (reply.crash !== undefined) {
				return resolve({ ...shown, status: "crashed", error: reply.crash });
			}
			const got = reply.got ?? [];
			const length = Math.max(got.length, c.expected.length);
			for (let index = 0; index < length; index++) {
				const same =
					index < got.length &&
					index < c.expected.length &&
					sameValue(got[index], c.expected[index], c.exact ?? false);
				if (same) continue;
				return resolve({
					...shown,
					status: "wrong",
					...(c.sample
						? {
								...(got.length === c.expected.length
									? {}
									: { returned: got.length }),
								detail: {
									index,
									command: c.commands[index] ?? null,
									expected: c.expected[index] ?? null,
									got: (got[index] ?? null) as Case["expected"][number],
								},
							}
						: {}),
				});
			}
			resolve({ ...shown, status: "passed" });
		};
	});
}
