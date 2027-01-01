import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sentenceStream } from "@slothprep/core/spoken";
import { openVoice, VOICES, type Voice } from "@slothprep/core/voice";
import { env } from "#/env";
import { repoRoot, stateDir } from "./drills.server";

// Made by voice/setup.sh.
const home = () => join(stateDir(), "voice");

/** Installed, and for this version of slothprep. */
export function voiceInstalled(): boolean {
	if (env.SLOTHPREP_VOICE) return true;
	try {
		const hash = createHash("sha256");
		for (const file of ["requirements.txt", "models.py"]) {
			hash.update(readFileSync(join(repoRoot(), "voice", file)));
		}
		const ready = readFileSync(join(home(), "ready"), "utf8");
		return ready.trim() === hash.digest("hex");
	} catch {
		return false;
	}
}

// Outside the module, because in development a changed file is loaded again
// and would leave the old process with its models running.
const shared = globalThis as { slothprepVoice?: Voice };

export function voiceRoom(): Voice {
	shared.slothprepVoice ??= openVoice({
		command: env.SLOTHPREP_VOICE
			? [env.SLOTHPREP_VOICE]
			: [join(home(), "env/bin/python"), join(repoRoot(), "voice/sidecar.py")],
		env: { HF_HOME: join(home(), "models") },
	});
	return shared.slothprepVoice;
}

/** For calls whose failure shows up in the next one anyway. */
const ignore = () => {};
export const warmVoice = () => void voiceRoom().warm().catch(ignore);
export const hush = () => void voiceRoom().hush().catch(ignore);

/** One interviewer keeps one voice, and another one may have another. */
function voiceOf(id: string): string {
	const n = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
	return VOICES[n % VOICES.length] ?? VOICES[0];
}

/** Says what `reply` writes, sentence by sentence while it is written. */
export async function aloud<T>(
	id: string,
	on: (part: { text?: string; sound?: string; problem?: string }) => void,
	reply: (onText: (text: string) => void) => Promise<T>,
): Promise<T> {
	let speech = Promise.resolve();
	let failed = false;
	const sentences = sentenceStream((sentence) => {
		speech = speech.then(async () => {
			if (failed) return;
			try {
				await voiceRoom().speak(sentence, voiceOf(id), (sound) =>
					on({ sound }),
				);
			} catch (e) {
				failed = true;
				on({ problem: e instanceof Error ? e.message : "No voice." });
			}
		});
	});
	const result = await reply((text) => {
		on({ text });
		sentences.push(text);
	});
	sentences.end();
	await speech;
	return result;
}

// One microphone at a time: the speech program follows a single answer.
let listener = "";

export function listen(key: string) {
	listener = key;
	voiceRoom().retry();
	return voiceRoom().listen();
}

export function listening(key: string): Voice {
	if (listener !== key) {
		throw new Error(
			"Another tab uses the microphone now. Close it there, or type your answer here.",
		);
	}
	return voiceRoom();
}
