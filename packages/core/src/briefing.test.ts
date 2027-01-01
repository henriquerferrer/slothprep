import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, it } from "vitest";
import {
	interviewerBriefing,
	parseNames,
	serializeNames,
	voiceBriefing,
} from "./briefing";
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

it("writes a briefing for a voice app without names or contact details", () => {
	writeFileSync(
		join(root, "cv.md"),
		"# Robin Example\n\nrobin@example.com, +49 170 0000000\n\n- Ran delivery for Blue Heron\n- Fixed a queue at Lumen Parcel\n",
	);
	const text = voiceBriefing(
		openWorkspace(root),
		{ slug: NORTHWIND, round: "behavioral", questions: 4, minutes: 20 },
		["Blue Heron"],
	);
	expect(text).toContain("one question at a time");
	expect(text).toContain("4 questions");
	expect(text).toContain("Northwind Robotics");
	expect(text).toContain("Lumen Parcel");
	expect(text).toMatch(/Interviewer:.*Candidate:/s);
	for (const secret of ["Blue Heron", "robin@example.com", "0000000"]) {
		expect(text).not.toContain(secret);
	}
	expect(text.length).toBeLessThan(9_000);
});

const brief = (cv: string, names: string[] = []) => {
	writeFileSync(join(root, "cv.md"), cv);
	return voiceBriefing(
		openWorkspace(root),
		{ slug: NORTHWIND, round: "behavioral", questions: 4, minutes: 20 },
		names,
	);
};

it("leaves names out however they are written, also of the company", () => {
	const text = brief(
		"# Robin\n\n## Work\n\n- Dock for Blue\n  Heron, twice\n- With Zoe Quill\n- Kept line\n",
		["Blue Heron", "Zoë Quill", "Northwind Robotics"],
	);
	expect(text).not.toMatch(/heron|quill|northwind/i);
	expect(text).toContain("Kept line");
	expect(text).toContain("Senior Platform Engineer");
});

it("leaves out a contact section and phone numbers of any country", () => {
	const text = brief(
		[
			"# Robin Example",
			"",
			"Staff engineer.",
			"",
			"## Contact",
			"",
			"- 12 Mill Lane, Porto",
			"- 912 345 678",
			"### Also",
			"- Flat 3",
			"",
			"## Work",
			"- Call 020 7946 0958, 06 12 34 56 78, 912 345 678 or 91-234-56-78-90",
			"- Served 100 000 000 requests, from 2018 - 2021",
			"",
			"**Personal details**",
			"Born in Porto",
			"",
			"## Talks",
			"- Contact lenses for robots, 2020",
		].join("\n"),
	);
	expect(text).not.toMatch(/Mill Lane|Flat 3|Born in|7946|345|34 56/);
	expect(text).toContain("Served 100 000 000 requests, from 2018 - 2021");
	expect(text).toContain("Contact lenses for robots, 2020");
});

const LANE = "12 Mill Lane, Porto";
it.each([
	`# Robin Example\n${LANE}\n\n## Contact\n- x\n\n# Experience\n- Led the thing`,
	`# Robin Example\n${LANE}\n\n## Contact\n- x\n\n**Experience**\n- Led the thing\n\n**Education**\n- Led the thing`,
	`# Contact\n${LANE}\n\n## Experience\n- Led the thing`,
	`# Robin Example\n${LANE}\n\n# Experience\n- Led the thing`,
	...[
		"Contact me",
		"Contact & links",
		"Get in touch",
		"Personal",
		"📞 Contact",
		"1. Contact",
		"Address & phone",
		"Home address",
		"Contacto",
		"Kontakt",
	].map(
		(h) =>
			`# Robin Example\n\nStaff engineer.\n\n## ${h}\n${LANE}\n\n## Work\n- Led the thing`,
	),
	`# Robin Example\n\nContact\n-------\n${LANE}\n\nWork\n----\n- Led the thing`,
	`ROBIN EXAMPLE\nSENIOR ENGINEER\n${LANE}\n\nEXPERIENCE\n- Led the thing`,
	`**Robin Example**\n**Senior Engineer**\n${LANE}\n\n**Experience**\n- Led the thing`,
	`# Robin Example\n\n## Contact\n### Work\n${LANE}\n### Home\n4 Mill Lane\n\n## Jobs\n- Led the thing`,
	`# Robin Example\n\n## Contact\n**Work address**\n${LANE}\n\n## Jobs\n- Led the thing`,
	`# Robin Example\n\n## About\n**Address:** ${LANE}\nAddress: ${LANE}\n\n## Work\n- Led the thing`,
])("leaves the address out and the work in: %j", (cv) => {
	const text = brief(cv);
	expect(text).not.toContain("Mill Lane");
	expect(text).toContain("Led the thing");
});

it("finds the end of a header without marked headings, and keeps its prose", () => {
	const text = brief(
		`# Ana Exemplo\nRua das Flores 12, 4050-262 Porto\n4050-262 Porto\nEngineer with 10 years in payments.\n\nEXPERIENCE\nLumen Parcel 2018-2021\n- Led the thing`,
	);
	expect(text).not.toMatch(/Flores|4050/);
	expect(text).toContain("Engineer with 10 years in payments.");
	expect(text).toContain("Lumen Parcel 2018-2021");
});

it.each([
	"## Contact lenses for robots",
	"## Personal projects",
	"## Links between teams",
	"### Links and integrations",
	"## Email and messaging platform",
	"## Personal & professional summary",
])("keeps a section that only sounds like contact details: %s", (h) => {
	expect(brief(`# R\n\n## Work\n- a\n\n${h}\n- Kept line`)).toContain(
		"Kept line",
	);
});

it.each([
	"912345678",
	"Tel: 912345678",
	"Phone 1234 5678",
	"5551234567",
	"12 34 56 78",
	"030 / 1234567",
	"06/12/34/56/78",
	"912–345–678",
	"(020) 7946 0958",
])("takes out the phone number %s", (phone) => {
	const text = brief(`# R\n\n## Work\n- Kept, ${phone}\n`);
	expect(/^- Kept,(.*)$/m.exec(text)?.[1]).not.toMatch(/\d/);
});

it.each([
	"Served 125 400 000 requests a month",
	"Budget of €125.400.000",
	"Engineer, 03.2019-06.2021",
	"2016.09-2019.06 Engineer",
	"2019 2020 2021",
	"See arXiv:2103.12345",
	"Budget 120 000-150 000",
	"p50 120 180 240 ms",
	"Head of Mobile (2018 – 2021)",
	"Engineer, Mobile, 2015-2018",
	"Mobile 10 000 000 downloads",
	"At 10/20/30/40 ms",
	"At 500/1000/2000/4000 rps",
	"SLO 99.95/99.99/99.999",
	"Handled 123456789 rows",
	"Moved 10.0.100.200 and 192.168.100.200",
])("leaves ordinary numbers in: %s", (line) => {
	expect(brief(`# R\n\n## Work\n- ${line}\n`)).toContain(line);
});

it("takes contact details out and leaves dates and sizes in", () => {
	const text = brief(
		[
			"# Robin Example",
			"12 Mill Lane, Porto | 170.555.0100 | +49.170.5550100",
			"+49\u00a0170\u00a05550100 · linkedin.com/in/robin-example",
			"",
			"## Lumen Parcel, Senior Engineer, 2018-2021",
			"- From 2018-03-01 on, 10 000 000 users (2018 - 2021)",
			"- Wrote github.com/robin/queue, mail robin [at] example.com or mailto:robin@example",
			"- Built it with Node.js and ASP.NET",
		].join("\n"),
	);
	for (const kept of [
		"## Lumen Parcel, Senior Engineer, 2018-2021",
		"From 2018-03-01 on, 10 000 000 users (2018 - 2021)",
		"Node.js and ASP.NET",
	]) {
		expect(text).toContain(kept);
	}
	expect(text).not.toMatch(
		/Mill Lane|555|linkedin|github|robin \[at\]|robin@|mailto/,
	);
});
