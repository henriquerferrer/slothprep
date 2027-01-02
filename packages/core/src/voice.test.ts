import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVoice, type Voice, VoiceError } from "./voice";

const stub = fileURLToPath(
	new URL("../test-support/stub-voice.mjs", import.meta.url),
);
let log: string;
let voice: Voice;
beforeEach(() => {
	log = join(mkdtempSync(join(tmpdir(), "slothprep-voice-")), "log");
});
afterEach(() => voice?.close());
const open = (mode = "", extra = {}) => {
	voice = openVoice({
		command: [stub],
		env: { SLOTHPREP_STUB_VOICE: mode, SLOTHPREP_STUB_VOICE_LOG: log },
		...extra,
	});
	return voice;
};
const calls = () =>
	readFileSync(log, "utf8")
		.trim()
		.split("\n")
		.map((l) => JSON.parse(l));
const pcm = Buffer.alloc(8000).toString("base64");

describe("the speech program", () => {
	it("hears an answer and says when it is over", async () => {
		open();
		expect(await voice.listen()).toMatchObject({ over: false, words: [] });
		let heard = await voice.hear(pcm);
		expect(heard.speaking).toBe(true);
		for (let i = 0; i < 5; i++) heard = await voice.hear(pcm);
		expect(heard.over).toBe(true);
		expect(heard.words[0]).toEqual(["Um,", 0, 0.4]);
		expect(heard.seconds).toBeGreaterThan(5);
	});

	it("speaks in parts, as they are ready", async () => {
		open();
		const parts: string[] = [];
		await voice.speak("Hello.", "alba", (p) => parts.push(p));
		expect(parts).toHaveLength(2);
		expect(calls()).toContainEqual({
			op: "speak",
			text: "Hello.",
			voice: "alba",
		});
	});

	it("starts once, when it is first needed, and without the network", async () => {
		open();
		await Promise.all([voice.listen(), voice.warm(), voice.warm()]);
		const starts = calls().filter((c) => c.op === "start");
		expect(starts).toEqual([{ op: "start", offline: "1" }]);
	});

	it("can leave the end of an answer to the button", async () => {
		open();
		await voice.listen();
		let heard = await voice.hear(pcm, { hold: true });
		for (let i = 0; i < 9; i++) heard = await voice.hear(pcm, { hold: true });
		expect(heard.over).toBe(false);
		// It can be switched in the middle of an answer.
		expect((await voice.hear(pcm)).over).toBe(true);
	});

	it("gives its memory back when nobody needs it, and that is no crash", async () => {
		open("", { idleMs: 150 });
		for (let i = 0; i < 3; i++) {
			await voice.listen();
			await new Promise((r) => setTimeout(r, 400));
		}
		await voice.listen();
		expect(calls().filter((c) => c.op === "start")).toHaveLength(4);
	});

	it("is started again once when it dies, and what was asked is refused", async () => {
		open("crash");
		await voice.listen();
		await voice.hear(pcm);
		await expect(voice.hear(pcm)).rejects.toThrow(VoiceError);
		// The new one works.
		expect(await voice.listen()).toMatchObject({ words: [] });
		await voice.hear(pcm);
		await expect(voice.hear(pcm)).rejects.toThrow(VoiceError);
		// It died twice: say so instead of trying for ever.
		await expect(voice.listen()).rejects.toThrow(/stopped twice/);
		expect(calls().filter((c) => c.op === "start")).toHaveLength(2);
	});

	it("can be tried again by hand after it gave up", async () => {
		open("dead");
		await expect(voice.listen()).rejects.toThrow(VoiceError);
		await expect(voice.listen()).rejects.toThrow(/stopped twice/);
		voice.retry();
		await expect(voice.listen()).rejects.toThrow(VoiceError);
		expect(calls().length).toBeGreaterThan(2);
	});

	it("does not take a reply that has the wrong form", async () => {
		open("garbage");
		await expect(voice.listen()).rejects.toThrow(VoiceError);
	});

	it("does not wait for ever", async () => {
		open("deaf", { timeoutMs: 300 });
		await expect(voice.listen()).rejects.toThrow(/too long/);
	});

	it("replaces a program that is stuck", async () => {
		// Long enough for a busy machine to start the next one.
		open("stuck-once", { timeoutMs: 1500 });
		await expect(voice.listen()).rejects.toThrow(/too long/);
		expect(await voice.listen()).toMatchObject({ words: [] });
		expect(calls().filter((c) => c.op === "start")).toHaveLength(2);
	});

	it("forgets a crash after a while without trouble", async () => {
		open("crash", { steadyMs: 200 });
		for (let i = 0; i < 3; i++) {
			await voice.listen();
			await new Promise((r) => setTimeout(r, 300));
			await voice.hear(pcm);
			await expect(voice.hear(pcm)).rejects.toThrow(VoiceError);
		}
		expect(await voice.listen()).toMatchObject({ words: [] });
	});

	it("is not put to rest while something is asked", async () => {
		open("slow", { idleMs: 100 });
		// Takes half a second, in which nothing else is asked.
		expect(await voice.listen()).toMatchObject({ words: [] });
		expect(calls().filter((c) => c.op === "start")).toHaveLength(1);
	});

	it("says what to do when it is not there", async () => {
		voice = openVoice({ command: ["/nowhere/python"] });
		await expect(voice.listen()).rejects.toThrow(/just voice-setup/);
	});

	it("never repeats what was said in an error", async () => {
		open("crash");
		await voice.listen();
		await voice.hear(pcm);
		const e = await voice.hear("U0VDUkVU").catch((e) => e);
		expect(`${e.message}${e.stack}`).not.toContain("U0VDUkVU");
	});
});

it("hears, writes down and speaks as it should, with stand-ins for the models", {
	timeout: 60_000,
}, () => {
	const run = spawnSync("python3", ["-m", "unittest", "discover"], {
		cwd: fileURLToPath(new URL("../../../voice", import.meta.url)),
		encoding: "utf8",
	});
	expect(run.stderr).toMatch(/Ran (?:19|[2-9]\d) tests[\s\S]*OK/);
});
