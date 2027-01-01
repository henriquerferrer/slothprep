import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { z } from "zod";
import { letGo } from "./let-go";

// Talks to voice/sidecar.py, which hears and speaks on this machine. One
// process for the whole app, since the models take seconds to load. What is
// said goes through its stdin and stdout only: no port, no file, no network.

const HeardSchema = z.object({
	/** The voice is heard right now. */
	speaking: z.boolean(),
	/** The answer has ended. */
	over: z.boolean(),
	words: z.array(z.tuple([z.string(), z.number(), z.number()])),
	/** From the first word to the last. */
	seconds: z.number().nonnegative(),
});
export type Heard = z.infer<typeof HeardSchema>;

const ReplySchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("ready"), id: z.number(), rate: z.number() }),
	HeardSchema.extend({ type: z.literal("heard"), id: z.number() }),
	z.object({ type: z.literal("sound"), id: z.number(), pcm: z.base64() }),
	z.object({ type: z.literal("done"), id: z.number() }),
	z.object({ type: z.literal("error"), id: z.number() }),
]);
type Reply = z.infer<typeof ReplySchema>;

export const VOICES = [
	"alba",
	"marius",
	"javert",
	"jean",
	"fantine",
	"cosette",
	"eponine",
	"azelma",
] as const;

const MESSAGE = {
	missing:
		"The speech program is not installed. Run just voice-setup, or type your answers.",
	stopped: "The speech program stopped and is starting again.",
	broken:
		"The speech program stopped twice, so it was not started again. Try again, or type your answers.",
	timeout: "The speech program took too long. Try again, or type your answer.",
	failed: "The speech program could not do that. Type your answer instead.",
} as const;
export type VoiceErrorKind = keyof typeof MESSAGE;

/** Says what went wrong without repeating anything that was said. */
export class VoiceError extends Error {
	override name = "VoiceError";
	readonly kind: VoiceErrorKind;
	constructor(kind: VoiceErrorKind) {
		super(MESSAGE[kind]);
		this.kind = kind;
	}
}

interface Waiting {
	onReply: (reply: Reply) => void;
	reject: (e: VoiceError) => void;
	timer: NodeJS.Timeout;
}

export type Voice = ReturnType<typeof openVoice>;

export function openVoice(opts: {
	command: readonly [string, ...string[]];
	env?: Record<string, string>;
	timeoutMs?: number;
	idleMs?: number;
	/** After this long without trouble, an old crash no longer counts. */
	steadyMs?: number;
}) {
	// The first request also waits for the models to load.
	const {
		command,
		timeoutMs = 60_000,
		idleMs = 15 * 60_000,
		steadyMs = 10 * 60_000,
	} = opts;
	let idle: NodeJS.Timeout | undefined;
	const waiting = new Map<number, Waiting>();
	let child: ChildProcess | null = null;
	/** Gives up on the process that runs now. */
	let giveUp = () => {};
	let deaths = 0;
	let gone: VoiceErrorKind | null = null;
	let closed = false;
	let n = 0;

	function start(): ChildProcess {
		const startedAt = Date.now();
		const [bin, ...args] = command;
		const now = spawn(bin, args, {
			env: {
				...process.env,
				// The models are on disk. Nothing here may use the network.
				HF_HUB_OFFLINE: "1",
				HF_HUB_DISABLE_TELEMETRY: "1",
				...opts.env,
			},
			stdio: ["pipe", "pipe", "ignore"],
		});
		letGo(now);
		child = now;
		const died = (kind: VoiceErrorKind) => {
			if (child !== now) return;
			child = null;
			if (kind === "missing") gone = kind;
			else {
				if (Date.now() - startedAt > steadyMs) deaths = 0;
				deaths++;
				if (deaths > 1) gone = "broken";
			}
			for (const w of waiting.values()) {
				clearTimeout(w.timer);
				w.reject(new VoiceError(gone ?? kind));
			}
			waiting.clear();
			// Ready again by the time the next question has been asked.
			if (!gone && !closed) start();
		};
		giveUp = () => {
			died("stopped");
			now.kill("SIGKILL");
		};
		now.on("error", () => died("missing"));
		now.on("close", () => died("stopped"));
		now.stdin?.on("error", () => {});
		if (now.stdout) {
			createInterface({ input: now.stdout }).on("line", (line) => {
				const reply = read(line);
				if (reply) waiting.get(reply.id)?.onReply(reply);
			});
		}
		return now;
	}

	function read(line: string): Reply | null {
		let json: unknown;
		try {
			json = JSON.parse(line);
		} catch {
			return null;
		}
		const reply = ReplySchema.safeParse(json);
		if (reply.success) return reply.data;
		const id = z.object({ id: z.number() }).safeParse(json);
		return id.success ? { type: "error", id: id.data.id } : null;
	}

	/** The models take gigabytes, which others can use when nobody practises. */
	function rest() {
		clearTimeout(idle);
		idle = setTimeout(() => {
			if (waiting.size > 0) return rest();
			const last = child;
			child = null;
			last?.kill();
		}, idleMs);
		idle.unref();
	}

	/** Sends one request. `take` returns the result once it is complete. */
	function ask<T>(
		request: { op: string; [key: string]: unknown },
		take: (reply: Reply) => { result: T } | null,
	): Promise<T> {
		return new Promise((resolve, reject) => {
			if (closed) return reject(new VoiceError("stopped"));
			if (gone) return reject(new VoiceError(gone));
			const to = child ?? start();
			const stuck = giveUp;
			rest();
			const id = ++n;
			const late = () => {
				waiting.delete(id);
				reject(new VoiceError("timeout"));
				// It works on one thing at a time, so everything else is stuck too.
				// The next request goes to a new one and not to this one's last breath.
				stuck();
			};
			const entry: Waiting = {
				reject,
				timer: setTimeout(late, timeoutMs),
				onReply(reply) {
					clearTimeout(entry.timer);
					const taken = reply.type === "error" ? null : take(reply);
					if (taken) {
						waiting.delete(id);
						resolve(taken.result);
					} else if (reply.type === "sound") {
						entry.timer = setTimeout(late, timeoutMs);
					} else {
						waiting.delete(id);
						reject(new VoiceError("failed"));
					}
				},
			};
			waiting.set(id, entry);
			to.stdin?.write(`${JSON.stringify({ id, ...request })}\n`);
		});
	}

	const heard = (reply: Reply) =>
		reply.type === "heard"
			? {
					result: {
						speaking: reply.speaking,
						over: reply.over,
						words: reply.words,
						seconds: reply.seconds,
					} satisfies Heard,
				}
			: null;
	const done = (reply: Reply) =>
		reply.type === "done" ? { result: undefined } : null;

	return {
		/** Starts an answer. What was heard before is forgotten. */
		listen: () => ask({ op: "listen" }, heard),
		/**
		 * Takes the next piece of sound, base64. With `hold`, only `finish` ends
		 * the answer, however long the silence.
		 */
		hear: (pcm: string, { hold = false } = {}) =>
			ask({ op: "audio", pcm, hold }, heard),
		/** Ends the answer here and writes down the rest. */
		finish: () => ask({ op: "finish" }, heard),
		speak: (text: string, voice: string, onSound: (pcm: string) => void) =>
			ask({ op: "speak", text, voice }, (reply) => {
				if (reply.type === "sound") onSound(reply.pcm);
				return done(reply);
			}),
		/** Stops what is being said, and everything waiting to be said. */
		hush: () => ask({ op: "hush" }, done),
		/** Loads the models, so nobody waits for them later. */
		warm: () => ask({ op: "hush" }, done),
		/** Forgets earlier crashes. */
		retry() {
			deaths = 0;
			gone = null;
		},
		close() {
			closed = true;
			clearTimeout(idle);
			child?.kill("SIGKILL");
		},
	};
}
