import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { askJson, ClaudeError, openChat } from "./claude";

const bin = fileURLToPath(
	new URL("../test-support/stub-claude.mjs", import.meta.url),
);
const schema = z.object({ word: z.string() }).meta({ title: "Test" });
let log: string;
beforeEach(() => {
	log = join(mkdtempSync(join(tmpdir(), "slothprep-stub-")), "log");
});
const calls = () =>
	readFileSync(log, "utf8")
		.trim()
		.split("\n")
		.map((l) => JSON.parse(l));
const ask = (mode = "", extra = {}) =>
	askJson({
		schema,
		system: "Judge it.",
		prompt: "PRIVATE text",
		model: "haiku",
		bin,
		env: { SLOTHPREP_STUB: mode, SLOTHPREP_STUB_LOG: log },
		...extra,
	});

describe("askJson", () => {
	it("returns output that fits the schema", async () => {
		expect(await ask()).toEqual({ word: "moss" });
	});

	it("gives Claude no tools, settings, servers, session or project", async () => {
		await ask();
		const [{ args, cwd, input }] = calls();
		const after = (flag: string) => args[args.indexOf(flag) + 1];
		expect(after("--tools")).toBe("");
		expect(after("--setting-sources")).toBe("");
		for (const flag of [
			"--strict-mcp-config",
			"--no-session-persistence",
			"--safe-mode",
			"--disable-slash-commands",
		]) {
			expect(args).toContain(flag);
		}
		expect(args).not.toContain("--dangerously-skip-permissions");
		expect(cwd).not.toContain("slothprep/");
		// Arguments are visible to other programs; private text goes by stdin.
		expect(args.join(" ")).not.toContain("PRIVATE");
		expect(input).toContain("PRIVATE");
	});

	it.each([
		["fail", "failed"],
		["garbage", "bad-output"],
		["signed-out", "signed-out"],
	])("turns %s into a typed error that quotes nothing", async (mode, kind) => {
		const e = await ask(mode).catch((e) => e);
		expect(e).toBeInstanceOf(ClaudeError);
		expect(e.kind).toBe(kind);
		expect(`${e.message} ${e.cause ?? ""}`).not.toMatch(/SECRET|PRIVATE|nope/);
	});

	it("stops a call that takes too long", async () => {
		const started = Date.now();
		await expect(ask("hang", { timeoutMs: 300 })).rejects.toMatchObject({
			kind: "timeout",
		});
		expect(Date.now() - started).toBeLessThan(3000);
	});

	it("can be cancelled", async () => {
		const stop = new AbortController();
		setTimeout(() => stop.abort(), 100);
		await expect(ask("hang", { signal: stop.signal })).rejects.toMatchObject({
			kind: "cancelled",
		});
	});

	it("says so when Claude Code is not installed", async () => {
		await expect(ask("", { bin: "/nope/claude" })).rejects.toMatchObject({
			kind: "missing",
		});
	});
});

describe("openChat", () => {
	const chat = (mode = "", extra = {}) =>
		openChat({
			system: "Interview.",
			model: "sonnet",
			bin,
			env: { SLOTHPREP_STUB: mode, SLOTHPREP_STUB_LOG: log },
			...extra,
		});

	it("streams replies and keeps one process for the whole talk", async () => {
		const c = chat();
		const parts: string[] = [];
		const first = await c.send("Begin", (t) => parts.push(t));
		expect(first).toContain("[question: ownership]");
		expect(parts.length).toBeGreaterThan(1);
		expect(parts.join("")).toBe(first);
		expect(await c.send("You may ask a follow-up.")).toContain("[follow-up]");
		c.close();
		await expect(c.send("x")).rejects.toMatchObject({ kind: "failed" });
		const [{ args }] = calls();
		expect(args[args.indexOf("--tools") + 1]).toBe("");
		expect(args).toContain("--safe-mode");
	});

	it("fails the waiting reply when the process dies", async () => {
		const e = await chat("fail")
			.send("PRIVATE")
			.catch((e) => e);
		expect(e.kind).toBe("failed");
		expect(e.message).not.toMatch(/SECRET|PRIVATE/);
	});

	it("gives up on a reply that takes too long, and is then closed", async () => {
		const c = chat("hang", { timeoutMs: 300 });
		await expect(c.send("x")).rejects.toMatchObject({ kind: "timeout" });
		expect(c.open).toBe(false);
	});
});
