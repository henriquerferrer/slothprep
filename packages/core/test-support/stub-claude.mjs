#!/usr/bin/env node
// Stands in for the `claude` command in tests: no login, no network.
// SLOTHPREP_STUB=fail|garbage|hang|signed-out picks a failure.
// SLOTHPREP_STUB_LOG=<file> records each call's arguments and input.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const mode = process.env.SLOTHPREP_STUB ?? "";
const log = (entry) => {
	if (process.env.SLOTHPREP_STUB_LOG) {
		appendFileSync(
			process.env.SLOTHPREP_STUB_LOG,
			`${JSON.stringify({ args, cwd: process.cwd(), ...entry })}\n`,
		);
	}
};
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

if (mode === "hang") {
	setInterval(() => {}, 1000);
} else if (mode === "fail") {
	process.stderr.write("boom: the prompt was SECRET\n");
	process.exit(1);
} else if (args.includes("stream-json")) {
	let asked = 0;
	for await (const line of createInterface({ input: process.stdin })) {
		const text = JSON.parse(line).message.content[0].text;
		log({ input: text });
		const reply = /coding assistant/.test(
			args[args.indexOf("--system-prompt") + 1],
		)
			? await assistant(text)
			: interviewer(text, asked++);
		for (const part of reply.match(/[\s\S]{1,12}/g) ?? []) {
			out({
				type: "stream_event",
				event: {
					type: "content_block_delta",
					delta: { type: "text_delta", text: part },
				},
			});
		}
		out({ type: "result", subtype: "success", is_error: false, result: reply });
	}
} else {
	let input = "";
	for await (const chunk of process.stdin) input += chunk;
	log({ input });
	if (mode === "signed-out") {
		out({
			type: "result",
			subtype: "success",
			is_error: true,
			result: "Not logged in · Please run /login",
		});
		process.exit(1);
	}
	const schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
	// The real one refuses it: "no schema with key or ref …".
	if ("$schema" in schema) {
		process.stderr.write("Error: --json-schema is not a valid JSON Schema\n");
		process.exit(1);
	}
	const { default: answers } = await import("./stub-answers.mjs");
	out({
		type: "result",
		subtype: "success",
		is_error: false,
		result: "",
		structured_output:
			mode === "garbage" ? { nope: 1 } : await answers(schema.title, input),
	});
}

/** Changes the first line it knows, or explains when it is asked why. */
async function assistant(text) {
	const question = text.slice(text.lastIndexOf("They write:") + 11).trim();
	if (question.includes("Take your time")) {
		await new Promise((done) => setTimeout(done, 3000));
	}
	if (/why/i.test(question)) {
		return "Because each command needs one result.\n\n```python\nresults = [1, 2]\n```";
	}
	if (question.includes("Add")) return additions(text.includes("times.py"));
	return `I count the arguments (${text.includes("The files now:") ? "with" : "without"} your code).

solution.py
<<<<<<< SEARCH
        results.append(None)
=======
        results.append(len(args))
>>>>>>> REPLACE

Run the tests to see what is missing.`;
}

/** Changes that only add lines, each of which fits again after that. */
function additions(severalFiles) {
	return `One line in the middle.

${severalFiles ? "times.py" : "solution.py"}
<<<<<<< SEARCH
${severalFiles ? "    start: int" : "    results = []"}
=======
${severalFiles ? "    start: int\n    step: int" : "    results = []\n    store = {}"}
>>>>>>> REPLACE

And one thing at the end.

<<<<<<< SEARCH
=======
class Node:
    pass
>>>>>>> REPLACE

${"This is one more thing to know about it.\n\n".repeat(30)}`;
}

function interviewer(text, n) {
	if (/must close/i.test(text))
		return "[close]\nThank you, that is all from me.";
	if (/may ask a follow-up/i.test(text) && n % 2 === 1) {
		return "[follow-up]\nWhat would you do differently now?";
	}
	const questions = [
		["ownership", "Tell me about a problem you took on that was not yours."],
		["conflict", "Tell me about a time you disagreed with your team."],
		["failure", "Tell me about something that went wrong."],
	];
	const [tag, q] = questions[Math.floor(n / 2) % questions.length];
	return `[question: ${tag}]\n${q}`;
}
