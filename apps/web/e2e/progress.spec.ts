import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { careerOpsDir, repo } from "./env";

// These read and write one progress file, so they run one after the other.
test.describe.configure({ mode: "default" });

const progressFile = (project: string) =>
	join(careerOpsDir(project), "interview-prep/progress.json");
const items = (project: string) =>
	JSON.parse(readFileSync(progressFile(project), "utf8")).items;

test("Today shows what is due and what ready means", async ({ page }) => {
	await page.goto("/");
	const due = page.getByRole("region", { name: "Practise today" });
	await expect(due.getByRole("link", { name: /Rate limiter/ })).toContainText(
		"20 December 2026",
	);
	const ready = page.getByRole("region", { name: "Are you ready?" });
	await expect(
		ready.getByRole("listitem").filter({ hasText: "Level 3 of a drill" }),
	).toContainText("0 of 2");
	await expect(
		ready.getByRole("listitem").filter({ hasText: "system design" }),
	).toContainText("Not measured yet");
	await due.getByRole("link", { name: /Rate limiter/ }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Rate limiter",
	);
});

test("finishing a drill schedules it", async ({ page }, info) => {
	await page.goto("/drills/text-store");
	await page.getByRole("button", { name: "Start the clock" }).click();
	await page
		.getByRole("textbox", { name: "solution.py" })
		.fill(
			readFileSync(repo("drills/text-store/reference/solution.py"), "utf8"),
		);
	for (const next of ["Level 2 of 3", "Level 3 of 3", "All levels passed"]) {
		await page.getByRole("button", { name: "Run the tests" }).click();
		await expect(page.getByText(next)).toBeVisible();
	}
	await expect(page.getByText(/^Comes back on \d+ \w+ \d{4}/)).toBeVisible();
	expect(items(info.project.name)["drill:text-store"].history).toMatchObject([
		{ rating: "easy" },
	]);
});

test("a problem from elsewhere is logged and comes back", async ({
	page,
}, info) => {
	await page.goto("/drills");
	await page.getByRole("link", { name: "Log a problem" }).click();
	await page.getByLabel("Name").fill("Merge intervals");
	await page.getByLabel("Link").fill("https://example.com/merge-intervals");
	await page.getByLabel("Medium").check();
	await page.getByLabel("Minutes").fill("31");
	await page.getByLabel("On my own").check();
	await page.getByRole("button", { name: "Save result" }).click();
	const row = page.getByRole("listitem").filter({ hasText: "Merge intervals" });
	await expect(row).toContainText("Hard");
	await row.getByRole("link", { name: "Log again" }).click();
	await expect(page.getByLabel("Name")).toHaveValue("Merge intervals");
	await page.getByLabel("Minutes").fill("12");
	await page.getByLabel("On my own").check();
	await page.getByRole("button", { name: "Save result" }).click();
	await expect(row).toContainText("Easy");
	expect(
		items(info.project.name)["problem:merge-intervals"].history,
	).toHaveLength(2);
});

test("a damaged progress file is reported and left alone", async ({
	page,
}, info) => {
	const file = progressFile(info.project.name);
	const good = readFileSync(file, "utf8");
	await page.goto("/drills/problems");
	writeFileSync(file, "{ broken");
	try {
		await page.getByLabel("Name").fill("Two sum");
		await page.getByLabel("Minutes").fill("5");
		await page.getByLabel("On my own").check();
		await page.getByRole("button", { name: "Save result" }).click();
		await expect(page.getByRole("alert")).toContainText(
			"progress.json is damaged",
		);
		expect(readFileSync(file, "utf8")).toBe("{ broken");

		await page.goto("/");
		await expect(page.getByText(/progress\.json is damaged/)).toBeVisible();
		await page.goto("/drills/problems");
		await expect(page.getByRole("alert")).toBeVisible();
		await expect(page.getByLabel("Name")).toHaveCount(0);
	} finally {
		writeFileSync(file, good);
	}
});
