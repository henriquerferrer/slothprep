import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { openWorkspace, WorkspaceError } from "./workspace";

const FIXTURE = fileURLToPath(
	new URL("../../../fixtures/career-ops", import.meta.url),
);
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "slothprep-ws-"));
	cpSync(FIXTURE, root, { recursive: true });
});

describe("reading", () => {
	it("joins a company's prep file, report and sessions", () => {
		const companies = openWorkspace(root).companies();
		const nw = companies.find((c) => c.company === "Northwind Robotics");
		expect(nw?.slug).toBe("northwind-robotics-senior-platform-engineer");
		expect(nw?.prep?.rounds).toHaveLength(3);
		expect(nw?.report?.score).toBe(4.4);
		expect(nw?.sessionIds).toEqual([
			"northwind-robotics-senior-platform-engineer-screen-2026-12-14",
		]);
		expect(nw?.interviews).toHaveLength(2);
		expect(companies.map((c) => c.company)).toContain("Halcyon Health");
		expect(companies.map((c) => c.company)).not.toContain("Tern & Vale");
	});

	it("keeps general notes apart from company prep", () => {
		const ws = openWorkspace(root);
		expect(ws.notes()).toEqual([{ id: "study-plan", title: "Study plan" }]);
		expect(ws.companies().map((c) => c.slug)).not.toContain("study-plan");
	});

	it("lists an unreadable session as a problem and keeps the others", () => {
		writeFileSync(join(root, "interview-prep/sessions/bad.md"), "SecretCo");
		const { sessions, problems } = openWorkspace(root).sessions();
		expect(sessions).toHaveLength(2);
		expect(problems).toEqual([
			{ path: "interview-prep/sessions/bad.md", reason: expect.any(String) },
		]);
		expect(JSON.stringify(problems)).not.toContain("SecretCo");
	});

	it("works on an empty career-ops", () => {
		const bare = mkdtempSync(join(tmpdir(), "slothprep-ws-"));
		writeFileSync(join(bare, "AGENTS.md"), "");
		mkdirSync(join(bare, "modes"));
		const ws = openWorkspace(bare);
		expect(ws.stories().stories).toEqual([]);
		expect(ws.companies()).toEqual([]);
		expect(ws.sessions().sessions).toEqual([]);
	});

	it("refuses a folder that is not career-ops", () => {
		expect(() => openWorkspace(tmpdir())).toThrow(WorkspaceError);
	});

	it("does not read outside the paths it lists", () => {
		const ws = openWorkspace(root);
		writeFileSync(join(root, ".env"), "KEY=1");
		expect(() => ws.read(".env")).toThrow(WorkspaceError);
		expect(() => ws.read("interview-prep/../.env")).toThrow(WorkspaceError);
		symlinkSync(join(root, ".env"), join(root, "interview-prep/link.md"));
		expect(() => ws.read("interview-prep/link.md")).toThrow(WorkspaceError);
	});
});

describe("writing", () => {
	it("writes inside interview-prep", () => {
		const ws = openWorkspace(root);
		ws.write("interview-prep/sessions/new.score.json", "{}");
		expect(
			readFileSync(
				join(root, "interview-prep/sessions/new.score.json"),
				"utf8",
			),
		).toBe("{}");
	});

	it.each([
		"data/applications.md",
		"reports/001-northwind-robotics-2026-12-01.md",
		"interview-prep/../data/applications.md",
		"interview-prep",
		"/etc/hosts",
	])("refuses %s", (path) => {
		expect(() => openWorkspace(root).write(path, "x")).toThrow(WorkspaceError);
	});

	it("refuses a symlink that leaves interview-prep", () => {
		symlinkSync(join(root, "data"), join(root, "interview-prep/out"));
		expect(() =>
			openWorkspace(root).write("interview-prep/out/applications.md", "x"),
		).toThrow(WorkspaceError);
	});

	it("refuses to overwrite a file that changed since it was read", () => {
		const ws = openWorkspace(root);
		const before = ws.read("interview-prep/story-bank.md");
		writeFileSync(join(root, "interview-prep/story-bank.md"), "changed");
		expect(() =>
			ws.write("interview-prep/story-bank.md", "mine", { expected: before }),
		).toThrow(/changed/);
	});

	it("never replaces an existing file when asked to create one", () => {
		const ws = openWorkspace(root);
		expect(() =>
			ws.write("interview-prep/story-bank.md", "x", { expected: null }),
		).toThrow(/changed/);
	});
});
