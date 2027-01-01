import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, it } from "vitest";
import { interviewerBriefing, parseNames, serializeNames } from "./briefing";
import { openWorkspace } from "./workspace";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "slothprep-brief-"));
	cpSync(
		fileURLToPath(new URL("../../../fixtures/career-ops", import.meta.url)),
		root,
		{ recursive: true },
	);
});
const NORTHWIND = "northwind-robotics-senior-platform-engineer";

it("tells the interviewer about the role and the CV, not the story bank", () => {
	const text = interviewerBriefing(openWorkspace(root), NORTHWIND);
	expect(text).toContain("Interview Intel: Northwind Robotics");
	expect(text).toContain("Robin Example");
	expect(text).not.toContain("**A (Action):**");
	expect(text).not.toContain("the-queue-that-ate-tuesday");
});

it("works without a company and without files", () => {
	expect(interviewerBriefing(openWorkspace(root), null)).toContain(
		"Robin Example",
	);
	expect(() =>
		interviewerBriefing(openWorkspace(root), "no-such-company"),
	).not.toThrow();
});

it("cuts very long files", () => {
	writeFileSync(join(root, "cv.md"), "word ".repeat(100_000));
	expect(interviewerBriefing(openWorkspace(root), null).length).toBeLessThan(
		40_000,
	);
});

it("reads and writes the names that must not be said", () => {
	const text = serializeNames(["Blue Heron", " Ada ", "", "Blue Heron"]);
	expect(parseNames(text)).toEqual(["Blue Heron", "Ada"]);
	expect(
		parseNames("# Title\n\nSome words.\n* One\n- Two <!-- x -->\n"),
	).toEqual(["One", "Two"]);
});

it("does not list the names file as a note", () => {
	writeFileSync(join(root, "interview-prep/confidential-names.md"), "- X\n");
	expect(
		openWorkspace(root)
			.notes()
			.map((n) => n.id),
	).not.toContain("confidential-names");
});
