import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { careerOpsDir } from "./env";

// These write to one file, so they run one after the other.
test.describe.configure({ mode: "default" });

test("editing a story saves to the file and keeps the other stories", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/story-bank.md",
	);
	const before = readFileSync(file, "utf8");
	await page.goto("/stories/six-weeks-to-a-pilot");
	await page.getByRole("link", { name: "Edit story" }).click();
	await page.getByLabel("Anchors").fill("fixed date\none ward\nevery Friday");
	await page.getByRole("button", { name: "Save story" }).click();

	await expect(page.getByRole("link", { name: "Edit story" })).toBeVisible();
	await page.reload();
	await expect(page.getByText("one ward", { exact: true })).toBeVisible();
	expect(readFileSync(file, "utf8")).toBe(
		before.replace(
			"prioritization, customer-focus\n",
			"prioritization, customer-focus\n**Anchors:** fixed date; one ward; every Friday\n",
		),
	);
});

test("typed text survives a change to the file made elsewhere", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/story-bank.md",
	);
	const change = (from: string, to: string) =>
		writeFileSync(file, readFileSync(file, "utf8").replace(from, to));
	await page.goto("/stories/saying-no-to-the-rewrite?edit=true");
	await page.getByLabel("Reflection").fill("My new reflection.");

	// Another story changes: nothing to warn about, and nothing is lost.
	change(
		"I would put the ledger in on day one;",
		"I would start with the ledger;",
	);
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange")),
	);
	await page.waitForTimeout(500);
	await expect(page.getByLabel("Reflection")).toHaveValue("My new reflection.");

	// This story changes: the save stops, keeps the text, and can go ahead.
	change("As tech lead I had to decide", "As the lead I had to decide");
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByRole("alert")).toContainText("changed in another");
	await expect(page.getByLabel("Reflection")).toHaveValue("My new reflection.");
	await page.getByRole("button", { name: "Save my changes anyway" }).click();
	await expect(page.getByRole("link", { name: "Edit story" })).toBeVisible();
	const saved = readFileSync(file, "utf8");
	expect(saved).toContain("**Reflection:** My new reflection.");
	expect(saved).toContain("As the lead I had to decide");
});

test("leaving with unsaved edits asks first", async ({ page }) => {
	await page.goto("/stories/the-queue-that-ate-tuesday?edit=true");
	await page.getByLabel("Result").fill("Half a thought");
	await page.getByRole("link", { name: "History" }).first().click();
	await expect(page.getByText("Your edits are not saved")).toBeVisible();
	await page.getByRole("button", { name: "Keep editing" }).click();
	await expect(page.getByLabel("Result")).toHaveValue("Half a thought");
	await page.getByRole("link", { name: "History" }).first().click();
	await page.getByRole("button", { name: "Discard edits" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("History");
});

test("a limit is explained in words", async ({ page }) => {
	await page.goto("/stories/the-queue-that-ate-tuesday?edit=true");
	await page.getByLabel("Anchors").fill("x".repeat(201));
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByRole("alert")).toHaveText(
		"Anchors: keep each one under 200 characters, and no more than 10.",
	);
});
