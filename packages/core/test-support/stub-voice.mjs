#!/usr/bin/env node
// Stands in for voice/sidecar.py in tests: no models, no microphone.
// SLOTHPREP_STUB_VOICE=dead|garbage|deaf|stuck-once|slow|crash picks a failure,
// and SLOTHPREP_STUB_VOICE_LOG=<file> records what each process was asked. While
// <file>.silent exists, it hears nothing, and while <file>.fluent exists, someone
// who never pauses: there is time, but no word until the end.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const mode = process.env.SLOTHPREP_STUB_VOICE ?? "";
const log = (entry) => {
	const file = process.env.SLOTHPREP_STUB_VOICE_LOG;
	if (file) appendFileSync(file, `${JSON.stringify(entry)}\n`);
};
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const starts = () =>
	readFileSync(process.env.SLOTHPREP_STUB_VOICE_LOG, "utf8").split('"start"')
		.length - 1;
log({ op: "start", offline: process.env.HF_HUB_OFFLINE });
if (mode === "dead") process.exit(1);

const ANSWER = "Um, I think we moved the traffic in two weeks, and I led it.";
const words = ANSWER.split(" ").map((w, i) => [w, i * 0.5, i * 0.5 + 0.4]);
let chunks = 0;
let over = false;
let silent = false;
let fluent = false;
const heard = (id) => {
	const said =
		silent || (fluent && !over)
			? []
			: over
				? words
				: words.slice(0, Math.max(0, chunks - 1) * 3);
	out({
		id,
		type: "heard",
		speaking: chunks > 0 && !over && !silent,
		over,
		words: said,
		seconds: said.at(-1)?.[2] ?? (fluent ? chunks * 2 : 0),
	});
};

out({ id: 0, type: "ready", rate: 24000 });
for await (const line of createInterface({ input: process.stdin })) {
	const { id, op, pcm, ...rest } = JSON.parse(line);
	log({
		op,
		...rest,
		...(pcm && { bytes: Buffer.from(pcm, "base64").length }),
	});
	if (mode === "garbage") {
		process.stdout.write("Loading weights\n");
		out({ id, type: "heard", over: "yes" });
	} else if (mode === "deaf" || (mode === "stuck-once" && starts() === 1)) {
		// Never answers.
	} else if (op === "listen") {
		chunks = 0;
		over = false;
		silent = existsSync(`${process.env.SLOTHPREP_STUB_VOICE_LOG}.silent`);
		fluent = existsSync(`${process.env.SLOTHPREP_STUB_VOICE_LOG}.fluent`);
		if (mode === "slow") await new Promise((r) => setTimeout(r, 500));
		heard(id);
	} else if (op === "audio") {
		// A crash in the middle of an answer.
		if (mode === "crash" && ++chunks === 2) process.exit(1);
		if (mode !== "crash" && ++chunks >= 6) over = !rest.hold && !silent;
		heard(id);
	} else if (op === "finish") {
		over = true;
		heard(id);
	} else if (op === "speak") {
		for (let i = 0; i < 2; i++) {
			out({ id, type: "sound", pcm: Buffer.alloc(4800).toString("base64") });
		}
		out({ id, type: "done" });
	} else if (op === "hush") {
		out({ id, type: "done" });
	}
}
