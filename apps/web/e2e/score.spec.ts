import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parseScore } from "@slothprep/core/score";
import { parseSession } from "@slothprep/core/sessions";
import { careerOpsDir } from "./env";

// Claude is replaced by packages/core/test-support/stub-claude.mjs, whose
// grader always finds the evidence missing.

test.describe.configure({ mode: "default" });

const folder = (project: string) =>
	join(careerOpsDir(project), "interview-prep/sessions");
const files = (project: string, start: string) =>
	readdirSync(folder(project)).filter((f) => f.startsWith(start));
const read = (project: string, name: string) =>
	readFileSync(join(folder(project), name), "utf8");

const fits = async (page: Page) => {
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		),
	).toBeLessThanOrEqual(0);
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(
		violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`),
	).toEqual([]);
};

test("a finished mock is scored and its weakest point comes back", async ({
	page,
}, info) => {
	await page.goto("/mock");
	await page.getByLabel("Questions", { exact: true }).fill("1");
	await page.getByRole("button", { name: "Start the interview" }).click();
	const answer = page.getByLabel("Your answer");
	await expect(answer).toBeEnabled();
	await answer.fill("Um, I rebuilt the import and it got a lot better.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(answer).toHaveValue("");
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/history\/practice-behavioral-/);

	const score = page.getByRole("region", { name: "Score" });
	await expect(score).toContainText("No hire");
	await expect(score).toContainText("medium confidence");
	await expect(score).toContainText("Evidence and results");
	await expect(score).toContainText("Um, I rebuilt the import");
	await expect(score).toContainText("1 quote or sentence was left out");
	await expect(page.getByText("You gave no result.")).toBeVisible();
	await expect(page.getByText(/^11 words/)).toBeVisible();
	await fits(page);

	const [file] = files(info.project.name, "practice-behavioral-").filter((f) =>
		f.endsWith(".score.json"),
	);
	expect(parseScore(read(info.project.name, file ?? "")).weakest).toBe(
		"evidence",
	);

	const next = page.getByRole("region", { name: "Practise next" });
	await expect(next).toContainText(/Comes back on|It is due now/);
	await expect(next).toContainText(/evidence and results\. A new question/i);
	await next.getByRole("link", { name: "Practise it now" }).click();
	await expect(page.getByLabel("Questions it must ask")).toHaveValue(
		/Which result are you most sure of/,
	);
	await expect(page.getByLabel("Questions", { exact: true })).toHaveValue("1");

	await page.goto("/history");
	const levels = page.getByRole("region", { name: "Your levels" });
	await expect(
		levels.getByRole("row", { name: /Evidence and results/ }),
	).toContainText("Missing");
	await fits(page);

	await page.goto("/");
	await expect(
		page
			.getByRole("region", { name: "Are you ready?" })
			.getByRole("listitem")
			.filter({ hasText: "mock interviews" }),
		// One question is practice, not an interview.
	).toContainText("Not measured yet");
});

test("a pasted transcript is imported and scored on content only", async ({
	page,
}, info) => {
	await page.goto("/history");
	await page.getByRole("link", { name: "Import a transcript" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Import a transcript",
	);
	const text = page.getByLabel("Transcript");
	await text.fill("No names in here.");
	await expect(page.getByText(/No speakers found/)).toBeVisible();
	await text.fill(
		"Dana: Why did you leave the old queue?\nSam: It lost messages when a worker died.\nDana: And then?\nSam: We moved to one that confirms.",
	);
	await page.getByLabel("Round").selectOption("technical");
	await page.getByLabel("Date").fill("2026-12-28");
	await page.getByLabel("A practice interview").check();
	await page.getByRole("radio", { name: /^Sam/ }).check();
	await expect(page.getByText("2 answers")).toBeVisible();
	await fits(page);
	await page.getByRole("button", { name: "Import and score" }).click();

	await expect(page).toHaveURL(/\/history\/practice-technical-2026-12-28/);
	const score = page.getByRole("region", { name: "Score" });
	await expect(score).toContainText("No hire");
	await expect(score).not.toContainText("Delivery");
	await expect(score).toContainText("on content only");
	await expect(page.getByText(/\d+ words/)).toHaveCount(0);

	const name = "practice-technical-2026-12-28";
	const session = parseSession(read(info.project.name, `${name}.md`));
	expect(session.source).toBe("mock");
	expect(session.turns.map((t) => t.question)).toEqual([
		"Why did you leave the old queue?",
		"And then?",
	]);
	expect(
		parseScore(read(info.project.name, `${name}.score.json`)).verbatim,
	).toBe(false);

	// Edited by hand afterwards: the score says it is about the older text.
	writeFileSync(
		join(folder(info.project.name), `${name}.md`),
		read(info.project.name, `${name}.md`).replace("one that confirms", "Kafka"),
	);
	await page.reload();
	await expect(score).toContainText("changed after it was scored");
	await expect(
		score.getByRole("button", { name: "Score it again" }),
	).toBeVisible();
});

test("a failed score says why and can be tried again", async ({
	page,
}, info) => {
	const id = "northwind-robotics-senior-platform-engineer-screen-2026-12-14";
	const file = join(folder(info.project.name), `${id}.score.json`);
	writeFileSync(file, "{ broken");
	await page.goto(`/history/${id}`);
	const score = page.getByRole("region", { name: "Score" });
	await expect(score.getByRole("alert")).toContainText("damaged");
	await score.getByRole("button", { name: "Score it again" }).click();
	await expect(score).toContainText("No hire");
	await expect(score.getByRole("alert")).toHaveCount(0);
	await expect(page.getByText(/^(It is due now|Comes back on)/)).toBeVisible();

	// Scoring it again replaces the result instead of adding one.
	const counted = () =>
		JSON.parse(
			readFileSync(
				join(careerOpsDir(info.project.name), "interview-prep/progress.json"),
				"utf8",
			),
		).items["question:evidence"].history.filter(
			(h: { ref: string }) => h.ref === id,
		);
	expect(counted()).toMatchObject([{ rating: "again" }]);
	const edited = JSON.parse(readFileSync(file, "utf8"));
	for (const d of edited.dimensions) d.level = d.id === "evidence" ? 2 : 3;
	writeFileSync(file, JSON.stringify(edited));
	writeFileSync(
		join(folder(info.project.name), `${id}.md`),
		read(info.project.name, `${id}.md`).replace("One month.", "Two months."),
	);
	await page.reload();
	await score.getByRole("button", { name: "Score it again" }).click();
	await expect(score.getByText(/changed after/)).toHaveCount(0);
	await expect(score).toContainText("Missing");
	expect(counted()).toMatchObject([{ rating: "again" }]);
});

test("an import can leave out labels that are not people, and never takes over an old score", async ({
	page,
}, info) => {
	const taken = "practice-final-2026-12-20";
	// Left behind when someone deleted only the session.
	writeFileSync(join(folder(info.project.name), `${taken}.score.json`), "{}");
	await page.goto("/import");
	await page
		.getByLabel("Transcript")
		.fill(
			"Dana: What did you check?\nSam: Two things.\nLatency: it was fine.\nDana: And later?\nSam: Again.\nLatency: still fine.\nPriya: Thank you both.",
		);
	// Spoke once, so it is offered and not decided.
	const priya = page.getByRole("checkbox", { name: "Priya" });
	await expect(priya).not.toBeChecked();
	await priya.check();
	await page.getByRole("checkbox", { name: "Latency" }).uncheck();
	await expect(page.getByRole("radio", { name: /^Latency/ })).toHaveCount(0);
	await page.getByRole("radio", { name: /^Sam/ }).check();
	const split = page.getByRole("region", { name: "How it is read" });
	await expect(split.getByRole("listitem").first()).toContainText(
		"Latency: it was fine.",
	);
	await expect(split).toContainText("Not saved");
	await expect(split).toContainText("Thank you both.");
	await page.getByLabel("Round").selectOption("final");
	await page.getByLabel("Date").fill("2026-12-20");
	await page.getByLabel("A practice interview").check();
	await fits(page);
	await page.getByRole("button", { name: "Import and score" }).click();
	await expect(page).toHaveURL(new RegExp(`/history/${taken}-2`));
	expect(
		parseSession(read(info.project.name, `${taken}-2.md`)).turns[0]?.answer,
	).toBe("Two things.\nLatency: it was fine.");
});

test("a question from the bank is asked again, and its mark changes", async ({
	page,
}, info) => {
	// The test below adds a part for another company.
	const bank = () =>
		readFileSync(
			join(careerOpsDir(info.project.name), "interview-prep/question-bank.md"),
			"utf8",
		).split("\n## Halcyon")[0] ?? "";
	const lost = "How do you know that no parcel update got lost?";
	const lines = bank().match(/^- /gm)?.length ?? 0;
	await page.goto("/questions");
	const asked = page.getByRole("region", { name: "Northwind Robotics" });
	// What went worst comes first.
	await expect(asked.getByRole("listitem").first()).toContainText(lost);
	await asked
		.getByRole("listitem")
		.filter({ hasText: lost })
		.getByRole("link", { name: /^Practise/ })
		.click();
	await expect(page.getByLabel("Company")).toHaveValue(
		"northwind-robotics-senior-platform-engineer",
	);
	await page.getByRole("button", { name: "Start the interview" }).click();
	// The stand-in asks something else, as Claude may with its own words.
	const answer = page.getByLabel("Your answer");
	await expect(answer).toBeEnabled();
	await answer.fill("I would count on both sides first.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(answer).toHaveValue("");
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page.getByRole("region", { name: "Score" })).toContainText(
		"No hire",
	);
	// The stub calls the first answer thin. The user's note stays.
	expect(bank()).toContain(`- 🟡 ${lost} — skipped the counting step`);
	// A question of a mock interview is not one that was really asked.
	expect(bank().match(/^- /gm)).toHaveLength(lines);

	await page.goto("/companies/northwind-robotics-senior-platform-engineer");
	await expect(
		page.getByRole("region", { name: "Asked before" }),
	).toContainText(lost);
});

test("of a real interview only the questions go into the bank", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/question-bank.md",
	);
	await page.goto("/history");
	await page.getByRole("link", { name: "Import a transcript" }).click();
	await page
		.getByLabel("Transcript")
		.fill(
			"Dana: Hi Sam, great to meet you. Can you hear me all right?\nSam: Yes, very well.\nDana: Perfect. I run the platform group, twelve people. Why did you leave your last job?\nSam: I wanted a smaller team.\nDana: Okay, that makes sense, thank you.\nSam: Thanks.",
		);
	await page
		.getByRole("combobox", { name: "Company" })
		.selectOption({ label: "Halcyon Health, Staff Engineer" });
	await page.getByLabel("Round").selectOption("screen");
	await page.getByLabel("Date").fill("2026-12-27");
	await page.getByLabel("A real interview").check();
	await page.getByRole("radio", { name: /^Sam/ }).check();
	await page.getByRole("button", { name: "Import and score" }).click();
	await expect(page.getByRole("region", { name: "Score" })).toContainText(
		"No hire",
	);
	const bank = readFileSync(file, "utf8");
	expect(bank).toMatch(
		/## Halcyon Health\n\n- \S+ Why did you leave your last job\?[^\n]*\n$/,
	);
	expect(bank).not.toContain("Dana");
	expect(bank).not.toContain("hear me");
	expect(bank).not.toContain("makes sense");
});
