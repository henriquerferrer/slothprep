import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parseSession } from "@slothprep/core/sessions";
import { careerOpsDir } from "./env";

// Claude is replaced by packages/core/test-support/stub-claude.mjs.

const sessions = (project: string) =>
	join(careerOpsDir(project), "interview-prep/sessions");

test("a mock asks one question at a time, counts live and saves a session", async ({
	page,
}, info) => {
	writeFileSync(
		join(
			careerOpsDir(info.project.name),
			"interview-prep/confidential-names.md",
		),
		"- Blue Heron\n",
	);
	await page.goto("/mock");
	await page
		.getByLabel("Company")
		.selectOption("halcyon-health-staff-engineer");
	await page.getByLabel("Round").selectOption("behavioral");
	await page.getByLabel("Questions", { exact: true }).fill("2");
	await page.getByRole("button", { name: "Start the interview" }).click();

	const question = page.getByRole("heading", { level: 1 });
	await expect(question).toHaveText(
		"Tell me about a problem you took on that was not yours.",
	);
	const answer = page.getByLabel("Your answer");
	await answer.fill("Um, I think we fixed it for Blue Heron, and I led it.");
	const live = page.getByRole("region", { name: "This answer" });
	await expect(live).toContainText("13 words");
	await expect(live.getByText("um")).toBeVisible();
	await expect(live.getByText("i think")).toBeVisible();
	await expect(live).toContainText("I 2, we 1");
	await expect(page.getByRole("alert")).toContainText("Blue Heron");
	const a11y = await new AxeBuilder({ page }).analyze();
	expect(a11y.violations).toEqual([]);

	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(question).toHaveText("What would you do differently now?");
	await expect(page.getByText("2 of 2")).toBeHidden();
	await answer.fill("I would write it down sooner.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(question).toHaveText(
		"Tell me about a time you disagreed with your team.",
	);
	await expect(page.getByText("Question 2 of 2")).toBeVisible();

	await answer.fill("We disagreed about a rewrite.");
	await page.reload();
	await expect(answer).toHaveValue("We disagreed about a rewrite.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "End it now" }).click();

	await expect(page).toHaveURL(/\/history\/halcyon-health/);
	await expect(page.getByText("I would write it down sooner.")).toBeVisible();
	const file = readdirSync(sessions(info.project.name)).find((f) =>
		f.startsWith("halcyon-health"),
	);
	const saved = parseSession(
		readFileSync(join(sessions(info.project.name), file ?? ""), "utf8"),
	);
	expect(saved.source).toBe("mock");
	expect(saved.questions).toBe(2);
	expect(saved.turns).toHaveLength(3);
	expect(saved.turns[2]?.competencies).toEqual(["conflict"]);

	// Practising the weakest point stays with the company.
	await page.getByRole("link", { name: "Practise it now" }).click();
	await expect(page.getByLabel("Company")).toHaveValue(
		"halcyon-health-staff-engineer",
	);
});

test("names that must not be said can be edited", async ({ page }) => {
	await page.goto("/mock/names");
	await page.getByLabel("Names").fill("Project Otter\nBlue Heron");
	await page.getByRole("button", { name: "Save names" }).click();
	await expect(page).toHaveURL(/\/mock$/);
	await page.goto("/mock/names");
	await expect(page.getByLabel("Names")).toHaveValue(
		"Project Otter\nBlue Heron",
	);
});

test("an interview left without an answer is not saved", async ({ page }) => {
	await page.goto("/mock");
	await page.getByRole("button", { name: "Start the interview" }).click();
	await expect(page.getByLabel("Your answer")).toBeEnabled();
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/mock$/);
	await expect(
		page.getByRole("heading", { level: 1, name: "Mock interview" }),
	).toBeVisible();
});

const begin = async (page: Page, questions = "3") => {
	await page.goto("/mock");
	await page.getByLabel("Questions", { exact: true }).fill(questions);
	await page.getByRole("button", { name: "Start the interview" }).click();
	await expect(page.getByLabel("Your answer")).toBeEnabled();
};

test("an answer is never filed under a question its tab did not show", async ({
	page,
	context,
}) => {
	await begin(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await expect(other.getByLabel("Your answer")).toBeEnabled();
	await page.getByLabel("Your answer").fill("I answer in the first tab.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"What would you do differently now?",
	);
	await other.getByLabel("Your answer").fill("I answer in the second tab.");
	await other.getByRole("button", { name: "Send answer" }).click();
	await expect(other.getByRole("alert")).toContainText("already has an answer");
	await expect(other.getByLabel("Your answer")).toHaveValue(
		"I answer in the second tab.",
	);
	await other.reload();
	await expect(other.getByRole("heading", { level: 1 })).toHaveText(
		"What would you do differently now?",
	);
});

test("a tab whose interview was ended elsewhere says what to do", async ({
	page,
	context,
}) => {
	await begin(page);
	await page.getByLabel("Your answer").fill("I answered this one here.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(page.getByLabel("Your answer")).toHaveValue("");
	await expect(page.getByLabel("Your answer")).toBeEnabled();
	const other = await context.newPage();
	await other.goto(page.url());
	await other.getByLabel("Your answer").fill("I answer in the second tab.");
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/history\//);
	await other.getByRole("button", { name: "Send answer" }).click();
	await expect(other.getByRole("alert")).toContainText(
		/was ended.*Copy it.*reload/,
	);
	await expect(other.getByLabel("Your answer")).toHaveValue(
		"I answer in the second tab.",
	);
	await other.reload();
	await expect(other).toHaveURL(/\/history\//);
});

test("an answer sends after a night, and again when the reply is lost", async ({
	page,
}) => {
	await begin(page);
	await page.evaluate(() => {
		for (const key of Object.keys(sessionStorage)) {
			if (!key.startsWith("mock-")) continue;
			const draft = JSON.parse(sessionStorage.getItem(key) ?? "{}");
			draft.startedAt -= 11 * 3_600_000;
			sessionStorage.setItem(key, JSON.stringify(draft));
		}
	});
	await page.reload();
	await page.getByLabel("Your answer").fill("I slept on it.");
	// The server gets it, the page never hears back.
	await page.route(
		"**/_serverFn/**",
		async (route) => {
			await route.fetch();
			await route.abort();
		},
		{ times: 1 },
	);
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(page.getByRole("alert")).toBeVisible();
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"What would you do differently now?",
	);
});

test("ending keeps an answer that was typed but not sent", async ({ page }) => {
	await begin(page);
	await page.getByLabel("Your answer").fill("My only answer, never sent.");
	// A double click opens the question and closes it again.
	await page.getByRole("button", { name: "End the interview" }).dblclick();
	await expect(
		page.getByRole("button", { name: "End without this answer" }),
	).toHaveCount(0);
	await expect(page.getByLabel("Your answer")).toBeEnabled();
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "Keep going" }).click();
	await expect(page.getByLabel("Your answer")).toBeFocused();
	await page.getByRole("button", { name: "End the interview" }).click();
	await page.getByRole("button", { name: "Send this answer and end" }).click();
	await expect(page).toHaveURL(/\/history\//);
	await expect(page.getByText("My only answer, never sent.")).toBeVisible();
	// Back leads to where it was started, not into a loop.
	await page.goBack();
	await expect(page).toHaveURL(/\/mock$/);
});

test("a briefing for a voice app can be copied", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.goto("/mock");
	await page.getByRole("link", { name: "Use a voice app instead" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Use a voice app",
	);
	await page
		.getByLabel("Company")
		.selectOption("northwind-robotics-senior-platform-engineer");
	const text = page.getByLabel("Briefing");
	await expect(text).toHaveValue(/Northwind Robotics/);
	await expect(text).toHaveValue(/one question at a time/);
	await page.getByRole("button", { name: "Copy the briefing" }).click();
	await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		await text.inputValue(),
	);
	await page.getByRole("link", { name: "Import the transcript" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Import a transcript",
	);
});
