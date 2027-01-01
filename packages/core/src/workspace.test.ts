import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { emptyProgress, type Progress, record } from "./schedule";
import { openWorkspace, WorkspaceError } from "./workspace";

const FIXTURE = fileURLToPath(
	new URL("../../../fixtures/career-ops", import.meta.url),
);
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "slothprep-ws-"));
	cpSync(FIXTURE, root, { recursive: true });
});

describe("presentations", () => {
	it("lists decks with their titles and passes over what has no slides", () => {
		const ws = openWorkspace(root);
		writeFileSync(
			join(root, "interview-prep/presentations/empty.md"),
			"\n---\n",
		);
		expect(ws.decks().decks.map((d) => [d.id, d.deck.title])).toEqual([
			[
				"moving-parcels-without-losing-any",
				"Moving parcels without losing any",
			],
		]);
		expect(ws.decks().decks[0]?.deck.slides).toHaveLength(5);
		expect(ws.notes().map((n) => n.id)).not.toContain("presentations");
	});

	it("reports a deck that cannot be read", () => {
		writeFileSync(
			join(root, "interview-prep/presentations/latin.md"),
			Buffer.from([0x23, 0x20, 0xe9]),
		);
		const { decks, problems } = openWorkspace(root).decks();
		expect(decks).toHaveLength(1);
		expect(problems[0]?.path).toBe("interview-prep/presentations/latin.md");
	});

	it("finds a free file name for a new deck", () => {
		const ws = openWorkspace(root);
		expect(ws.newDeckId("Moving parcels without losing any")).toBe(
			"moving-parcels-without-losing-any-2",
		);
		expect(ws.newDeckId("Zwölf Wege")).toBe("zwolf-wege");
		expect(ws.newDeckId("…")).toBe("presentation");
	});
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

	it("skips one unreadable company file and reports it", () => {
		writeFileSync(join(root, "secret.txt"), "x");
		symlinkSync(join(root, "secret.txt"), join(root, "interview-prep/out.md"));
		const tracker = join(root, "data/applications.md");
		writeFileSync(
			tracker,
			readFileSync(tracker, "utf8").replace(
				"reports/002-halcyon",
				"reports/old/002-halcyon",
			),
		);
		const ws = openWorkspace(root);
		expect(ws.companies().map((c) => c.company)).toEqual([
			"Halcyon Health",
			"Northwind Robotics",
		]);
		expect(ws.notes()).toHaveLength(1);
		expect(ws.problems()).toEqual([
			{ path: "interview-prep/out.md", reason: expect.any(String) },
		]);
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

	it("refuses a file that is not UTF-8, so saving cannot damage it", () => {
		const bank = join(root, "interview-prep/story-bank.md");
		writeFileSync(bank, Buffer.from([0x63, 0x61, 0x66, 0xe9]));
		expect(() => openWorkspace(root).stories()).toThrow(/UTF-8/);
	});

	it("keeps a byte order mark and the file's permissions", () => {
		const bank = join(root, "interview-prep/story-bank.md");
		writeFileSync(bank, "\uFEFFhello");
		chmodSync(bank, 0o600);
		const ws = openWorkspace(root);
		const before = ws.read("interview-prep/story-bank.md") ?? "";
		ws.write("interview-prep/story-bank.md", `${before}!`, {
			expected: before,
		});
		expect(readFileSync(bank, "utf8")).toBe("\uFEFFhello!");
		expect(statSync(bank).mode & 0o777).toBe(0o600);
	});

	it("reports a dangling folder link without an absolute path", () => {
		symlinkSync(join(root, "nowhere"), join(root, "interview-prep/gone"));
		try {
			openWorkspace(root).write("interview-prep/gone/x.json", "x");
			expect.unreachable();
		} catch (e) {
			expect(e).toBeInstanceOf(WorkspaceError);
			expect(String(e)).not.toContain(root);
		}
	});

	it("never replaces an existing file when asked to create one", () => {
		const ws = openWorkspace(root);
		expect(() =>
			ws.write("interview-prep/story-bank.md", "x", { expected: null }),
		).toThrow(/changed/);
	});
});

describe("links out of interview-prep", () => {
	const prep = (p: string) => join(root, "interview-prep", p);

	it("does not create a new file behind a linked folder", () => {
		symlinkSync(join(root, "data"), prep("out"));
		expect(() =>
			openWorkspace(root).write("interview-prep/out/new.md", "x"),
		).toThrow(WorkspaceError);
		expect(existsSync(join(root, "data/new.md"))).toBe(false);
	});

	it("does not overwrite a file behind a linked file", () => {
		const tracker = join(root, "data/applications.md");
		const before = readFileSync(tracker, "utf8");
		symlinkSync(tracker, prep("mine.md"));
		expect(() =>
			openWorkspace(root).write("interview-prep/mine.md", "x"),
		).toThrow(WorkspaceError);
		expect(readFileSync(tracker, "utf8")).toBe(before);
	});
});

describe("unreadable files", () => {
	const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9]);

	it("lists every unreadable file and keeps the companies", () => {
		for (const f of [
			"interview-prep/story-bank.md",
			"data/active-interviews.md",
		]) {
			writeFileSync(join(root, f), latin1);
		}
		const ws = openWorkspace(root);
		expect(ws.problems().map((p) => p.path)).toEqual([
			"interview-prep/story-bank.md",
			"data/active-interviews.md",
		]);
		expect(ws.companies().map((c) => c.company)).toContain(
			"Northwind Robotics",
		);
	});
});

it("replaces a file in one step", () => {
	const bank = join(root, "interview-prep/story-bank.md");
	const before = statSync(bank).ino;
	openWorkspace(root).write("interview-prep/story-bank.md", "new");
	expect(statSync(bank).ino).not.toBe(before);
	expect(
		readdirSync(join(root, "interview-prep")).filter((f) => f.endsWith(".tmp")),
	).toEqual([]);
});

it("lists sessions newest first", () => {
	const dir = join(root, "interview-prep/sessions");
	for (const date of ["2027-01-03", "2026-01-01", "2027-02-01"]) {
		writeFileSync(
			join(dir, `a-${date}.md`),
			`---\ncompany: A\nround: screen\ndate: ${date}\n---\n`,
		);
	}
	const dates = openWorkspace(root)
		.sessions()
		.sessions.map((s) => s.session.date);
	expect(dates).toEqual([...dates].sort().reverse());
	expect(dates[0]).toBe("2027-02-01");
});
describe("progress", () => {
	const change = (p: Progress) =>
		record(
			p,
			{ key: "drill:a", kind: "drill", title: "A" },
			{ ref: "1", at: "2027-01-01T10:00:00.000Z", rating: "good", seconds: 1 },
		);

	it("starts empty, and saves beside the prep files", () => {
		const ws = openWorkspace(root);
		expect(ws.progress()).toEqual({ progress: emptyProgress(), problem: null });
		ws.updateProgress(change);
		expect(ws.progress().progress?.items["drill:a"]?.title).toBe("A");
		expect(existsSync(join(root, "interview-prep/progress.json"))).toBe(true);
	});

	it("does not write over what another program saved meanwhile", () => {
		const ws = openWorkspace(root);
		ws.updateProgress(change);
		const file = join(root, "interview-prep/progress.json");
		const theirs = readFileSync(file, "utf8").replace('"A"', '"Theirs"');
		expect(() =>
			ws.updateProgress((p) => {
				writeFileSync(file, theirs);
				return { ...p, items: {} };
			}),
		).toThrow(/changed since/);
		expect(readFileSync(file, "utf8")).toBe(theirs);
	});

	it("reports a damaged file and never writes over it", () => {
		const ws = openWorkspace(root);
		const file = join(root, "interview-prep/progress.json");
		writeFileSync(file, '{"version":1,"items":');
		expect(ws.progress()).toMatchObject({
			progress: null,
			problem: { path: "interview-prep/progress.json" },
		});
		expect(() => ws.updateProgress(change)).toThrow(/progress\.json/);
		expect(readFileSync(file, "utf8")).toBe('{"version":1,"items":');
		expect(ws.problems().map((p) => p.path)).toContain(
			"interview-prep/progress.json",
		);
	});
});
