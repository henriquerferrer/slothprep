import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Runs code in a Node of its own and says whether it ends by itself. */
async function ends(code: string) {
	const node = spawn(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			`import { registerHooks } from "node:module";
			registerHooks({
				resolve: (name, context, next) =>
					next(/^\\.\\/[\\w-]+$/.test(name) ? name + ".ts" : name, context),
			});
			${code}
			console.log("answered");`,
		],
		{ stdio: ["ignore", "pipe", "inherit"] },
	);
	let said = "";
	node.stdout.on("data", (d) => {
		said += d;
	});
	const late = setTimeout(() => node.kill("SIGKILL"), 5000);
	const [status] = await once(node, "close");
	clearTimeout(late);
	return { said: said.trim(), status };
}

// A server that was told to stop waits for everything it still holds on to.
it("the speech program does not keep a stopped server alive", async () => {
	expect(
		await ends(`
			const { openVoice } = await import(${JSON.stringify(at("./voice.ts"))});
			const voice = openVoice({ command: [${JSON.stringify(at("../test-support/stub-voice.mjs"))}] });
			await voice.listen();`),
	).toEqual({ said: "answered", status: 0 });
}, 10_000);

it("an interview that is open does not keep a stopped server alive", async () => {
	expect(
		await ends(`
			const { openChat } = await import(${JSON.stringify(at("./claude.ts"))});
			const chat = openChat({ system: "s", model: "m", bin: ${JSON.stringify(at("../test-support/stub-claude.mjs"))} });
			await chat.send("Hello");`),
	).toEqual({ said: "answered", status: 0 });
}, 10_000);
