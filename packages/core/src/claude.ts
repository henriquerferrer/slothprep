import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { letGo } from "./let-go";

// Runs Claude through the user's own Claude Code. It gets no tools, settings,
// servers, memory or project, and starts in an empty folder: all it knows is
// the text passed here. That text goes in by stdin, because other programs on
// the machine can see a command's arguments.

export type ClaudeErrorKind =
	| "missing"
	| "signed-out"
	| "limit"
	| "timeout"
	| "cancelled"
	| "bad-output"
	| "failed";

const MESSAGE: Record<ClaudeErrorKind, string> = {
	missing:
		"Claude Code was not found. Install it, or set SLOTHPREP_CLAUDE to its path.",
	"signed-out":
		"Claude Code is signed out. Run claude in a terminal to sign in.",
	limit: "Your Claude usage limit is reached. Try again when it resets.",
	timeout: "Claude took too long to answer. Try again.",
	cancelled: "Stopped.",
	"bad-output": "Claude's answer did not have the expected form. Try again.",
	failed: "Claude Code stopped with an error. Try again.",
};

/** Says what went wrong without repeating the prompt or the reply. */
export class ClaudeError extends Error {
	override name = "ClaudeError";
	readonly kind: ClaudeErrorKind;
	constructor(kind: ClaudeErrorKind) {
		super(MESSAGE[kind]);
		this.kind = kind;
	}
}

interface Common {
	system: string;
	model: string;
	/** Defaults to SLOTHPREP_CLAUDE, then `claude`. */
	bin?: string;
	env?: Record<string, string>;
	timeoutMs?: number;
}

function start({ system, model, bin, env }: Common, args: string[]) {
	const cwd = mkdtempSync(join(tmpdir(), "sloth-claude-"));
	const child = spawn(
		bin ?? (process.env.SLOTHPREP_CLAUDE || "claude"),
		[
			"-p",
			"--model",
			model,
			"--tools",
			"",
			"--safe-mode",
			"--strict-mcp-config",
			"--setting-sources",
			"",
			"--disable-slash-commands",
			"--no-session-persistence",
			"--system-prompt",
			system,
			...args,
		],
		{
			cwd,
			env: { ...process.env, ...env },
			stdio: ["pipe", "pipe", "ignore"],
		},
	);
	child.once("close", () => rmSync(cwd, { recursive: true, force: true }));
	child.once("error", () => rmSync(cwd, { recursive: true, force: true }));
	child.stdin.on("error", () => {});
	return child;
}

const kill = (child: ChildProcess) => {
	if (child.exitCode === null) child.kill("SIGKILL");
};

const ResultSchema = z.looseObject({
	type: z.literal("result"),
	is_error: z.boolean().default(false),
	result: z.string().default(""),
	structured_output: z.unknown().optional(),
});

function failureOf(text: string): ClaudeErrorKind {
	if (/not logged in|\/login|authentication|oauth/i.test(text)) {
		return "signed-out";
	}
	if (/usage limit|rate limit|limit reached|hit your .*limit/i.test(text)) {
		return "limit";
	}
	return "failed";
}

/** Claude Code refuses a schema that names its own version. */
function jsonSchema(schema: z.ZodType) {
	const { $schema: _, ...rest } = z.toJSONSchema(schema, { io: "input" });
	return rest;
}

/** One question, one answer that fits `schema`. */
export function askJson<S extends z.ZodType>(
	opts: Common & { schema: S; prompt: string; signal?: AbortSignal },
): Promise<z.output<S>> {
	const { schema, prompt, signal, timeoutMs = 180_000 } = opts;
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(new ClaudeError("cancelled"));
		const child = start(opts, [
			"--output-format",
			"json",
			"--json-schema",
			JSON.stringify(jsonSchema(schema)),
		]);
		let out = "";
		const end = (kind: ClaudeErrorKind) => {
			reject(new ClaudeError(kind));
			kill(child);
		};
		const timer = setTimeout(() => end("timeout"), timeoutMs);
		const cancel = () => end("cancelled");
		signal?.addEventListener("abort", cancel, { once: true });
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (d: string) => {
			out += d;
		});
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", cancel);
		};
		child.on("error", () => {
			done();
			reject(new ClaudeError("missing"));
		});
		child.on("close", () => {
			done();
			let result: z.infer<typeof ResultSchema>;
			try {
				result = ResultSchema.parse(JSON.parse(out));
			} catch {
				return reject(new ClaudeError("failed"));
			}
			if (result.is_error) {
				return reject(new ClaudeError(failureOf(result.result)));
			}
			const answer = schema.safeParse(result.structured_output);
			if (!answer.success) return reject(new ClaudeError("bad-output"));
			resolve(answer.data);
		});
		child.stdin.end(prompt);
	});
}

export interface Chat {
	readonly open: boolean;
	/** Sends one message. `onText` gets the reply as it is written. */
	send(text: string, onText?: (part: string) => void): Promise<string>;
	close(): void;
}

/** A conversation that stays in one process, so each reply starts quickly. */
export function openChat(opts: Common): Chat {
	const { timeoutMs = 60_000 } = opts;
	const child = start(opts, [
		"--input-format",
		"stream-json",
		"--output-format",
		"stream-json",
		"--include-partial-messages",
		"--verbose",
	]);
	letGo(child);
	let open = true;
	let waiting: {
		resolve: (text: string) => void;
		reject: (e: ClaudeError) => void;
		onText?: (part: string) => void;
	} | null = null;

	const fail = (kind: ClaudeErrorKind) => {
		open = false;
		waiting?.reject(new ClaudeError(kind));
		waiting = null;
		kill(child);
	};
	child.on("error", () => fail("missing"));
	child.on("close", () => fail("failed"));
	createInterface({ input: child.stdout }).on("line", (line) => {
		let message: Record<string, unknown>;
		try {
			message = JSON.parse(line);
		} catch {
			return;
		}
		if (message.type === "stream_event") {
			const event = message.event as {
				type?: string;
				delta?: { type?: string; text?: string };
			};
			if (event?.delta?.type === "text_delta" && event.delta.text) {
				waiting?.onText?.(event.delta.text);
			}
			return;
		}
		if (message.type !== "result") return;
		const result = ResultSchema.safeParse(message);
		if (!result.success) return fail("failed");
		if (result.data.is_error) return fail(failureOf(result.data.result));
		waiting?.resolve(result.data.result);
		waiting = null;
	});

	return {
		get open() {
			return open;
		},
		send(text, onText) {
			if (!open || waiting) return Promise.reject(new ClaudeError("failed"));
			return new Promise<string>((resolve, reject) => {
				waiting = { resolve, reject, ...(onText && { onText }) };
				child.stdin.write(
					`${JSON.stringify({
						type: "user",
						message: { role: "user", content: [{ type: "text", text }] },
					})}\n`,
				);
				const timer = setTimeout(() => fail("timeout"), timeoutMs);
				const settle =
					<T>(f: (v: T) => void) =>
					(v: T) => {
						clearTimeout(timer);
						f(v);
					};
				waiting.resolve = settle(resolve);
				waiting.reject = settle(reject);
			});
		},
		close() {
			open = false;
			kill(child);
		},
	};
}
