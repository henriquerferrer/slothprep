import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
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
	expect(saved.turns).toHaveLength(3);
	expect(saved.turns[2]?.competencies).toEqual(["conflict"]);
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
