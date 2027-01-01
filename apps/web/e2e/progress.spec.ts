import {
	chmodSync,
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { write } from "./editor";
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
		ready.getByRole("listitem").filter({ hasText: "Three levels of a drill" }),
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
	await write(
		page.getByRole("textbox", { name: "solution.py" }),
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

test("a finished drill that could not be scheduled is scheduled later", async ({
	page,
}, info) => {
	// The file can be read, but the folder it really is in cannot be written.
	const file = progressFile(info.project.name);
	const locked = join(dirname(file), "locked");
	mkdirSync(locked, { recursive: true });
	renameSync(file, join(locked, "progress.json"));
	symlinkSync(join(locked, "progress.json"), file);
	await page.goto("/drills/cache");
	await page.getByRole("button", { name: /Start the clock|Continue/ }).click();
	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("region", { name: "Test results" }),
	).toBeVisible();
	chmodSync(locked, 0o555);
	try {
		await page.getByRole("button", { name: "Stop here" }).click();
		await page.getByRole("button", { name: "End this attempt" }).click();
		await expect(page.getByRole("alert")).toContainText("not saved yet");
		await page.goto("/");
		const due = page.getByRole("region", { name: "Practise today" });
		await expect(due.getByRole("alert")).toBeVisible();
		await page.goto("/drills/problems");
		await expect(page.getByLabel("Name")).toBeVisible();
		await page.goBack();
		await page.goBack();
	} finally {
		chmodSync(locked, 0o755);
		unlinkSync(file);
		renameSync(join(locked, "progress.json"), file);
	}
	await page.reload();
	await expect(page.getByText(/^Comes back on/)).toBeVisible();
	await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a problem that could not be saved stays in the form", async ({
	page,
}, info) => {
	await page.goto("/drills/problems");
	await page.getByLabel("Name").fill("Word ladder");
	await page.getByLabel("Minutes").fill("20");
	await page.getByLabel("With a hint").check();
	await page.route("**/_serverFn/**", (r) =>
		r.request().method() === "POST" ? r.abort() : r.continue(),
	);
	await page.getByRole("button", { name: "Save result" }).click();
	await expect(page.getByRole("alert")).toContainText("is not running");
	await expect(page.getByLabel("Name")).toHaveValue("Word ladder");
	await expect(page.getByLabel("Minutes")).toHaveValue("20");
	await page.unroute("**/_serverFn/**");
	// The file breaks and is repaired meanwhile; coming back to the window reads it.
	const file = progressFile(info.project.name);
	const good = readFileSync(file, "utf8");
	const look = () =>
		page.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
		);
	writeFileSync(file, "{ broken");
	const damaged = page.getByText(/progress\.json is damaged/);
	await expect(async () => {
		await look();
		await expect(damaged).toBeVisible({ timeout: 300 });
	}).toPass({ timeout: 10_000 });
	writeFileSync(file, good);
	await expect(async () => {
		await look();
		await expect(damaged).toBeHidden({ timeout: 300 });
	}).toPass({ timeout: 10_000 });
	await expect(page.getByLabel("Name")).toHaveValue("Word ladder");

	// This save arrives, but the answer does not. Then the result is corrected.
	await page.route("**/_serverFn/**", async (r) => {
		if (r.request().method() !== "POST") return r.continue();
		await r.fetch();
		await r.abort();
	});
	await page.getByRole("button", { name: "Save result" }).click();
	await expect
		.poll(() => items(info.project.name)["problem:word-ladder"]?.history.length)
		.toBe(1);
	await expect(page.getByRole("alert")).toContainText("is not running");
	await page.unroute("**/_serverFn/**");
	await page.getByLabel("Name").fill("Word ladder two");
	await page.getByLabel("Minutes").fill("50");
	await page.getByLabel("I did not").check();
	// Two clicks at once are one result.
	await page
		.getByRole("button", { name: "Save result" })
		.evaluate((b: HTMLButtonElement) => {
			b.click();
			b.click();
		});
	await expect(
		page.getByRole("listitem").filter({ hasText: "Word ladder two" }),
	).toBeVisible();
	await expect(page.getByLabel("Name")).toHaveValue("");
	await expect(page.getByLabel("Name")).toBeFocused();
	await expect(
		page
			.getByRole("main")
			.getByText(/^Saved Word ladder two\. It comes back on/),
	).toBeInViewport();
	const saved = items(info.project.name);
	expect(saved["problem:word-ladder"]).toBeUndefined();
	expect(saved["problem:word-ladder-two"].history).toMatchObject([
		{ solved: "no", seconds: 3000, rating: "again" },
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
		const due = page.getByRole("region", { name: "Practise today" });
		await expect(due).toContainText("progress.json is damaged");
		await expect(due).not.toContainText("Nothing is due");
		await expect(page.getByText("Not measured yet")).toHaveCount(0);
		await page.goto("/drills/problems");
		await expect(page.getByRole("alert")).toBeVisible();
		await expect(page.getByLabel("Name")).toHaveCount(0);
	} finally {
		writeFileSync(file, good);
	}
});
