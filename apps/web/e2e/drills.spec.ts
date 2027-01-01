import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { repo, stateDir } from "./env";

const solved = (drill: string) =>
	readFileSync(repo(`drills/${drill}/reference/solution.py`), "utf8");

test("a wrong solution is explained, a right one unlocks the next level", async ({
	page,
}, info) => {
	await page.goto("/drills");
	await page.getByRole("link", { name: /^Key-value store/ }).click();
	await page.getByRole("button", { name: "Start the clock" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Key-value store",
	);
	await expect(page.getByRole("timer")).toContainText("of 10:00");
	await expect(page.getByText("The store now remembers its past")).toBeHidden();

	const editor = page.getByRole("textbox", { name: "solution.py" });
	await editor.fill(
		"def simulate(commands):\n    print('here')\n    return [None for _ in commands]\n",
	);
	await page.getByRole("button", { name: "Run the tests" }).click();
	const results = page.getByRole("region", { name: "Test results" });
	await expect(results).toContainText("of 5 tests pass");
	await expect(results).toContainText('["get", "a"]');
	await expect(results).toContainText("here");
	await expect(results).toContainText("thousands of writes");

	await editor.fill(solved("kv-store"));
	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("heading", { name: "Level 2: Values at a time" }),
	).toBeVisible();
	await expect(page.getByRole("status")).toContainText("Level 1 passed");

	const attempts = join(stateDir(info.project.name), "attempts");
	const id = readdirSync(attempts).find((d) => d.startsWith("kv-store")) ?? "";
	expect(
		readFileSync(join(attempts, id, "runs/1/solution.py"), "utf8"),
	).toContain("print('here')");
	expect(readFileSync(join(attempts, id, "runs/2/solution.py"), "utf8")).toBe(
		solved("kv-store"),
	);
});

test("a draft is still there after a reload, and stopping shows the review", async ({
	page,
}) => {
	await page.goto("/drills/cache");
	await page.getByRole("button", { name: "Start the clock" }).click();
	const editor = page.getByRole("textbox", { name: "solution.py" });
	await editor.fill("# my draft\n");
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await page.reload();
	await expect(editor).toContainText("# my draft");

	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("region", { name: "Test results" }),
	).toContainText("no simulate(commands) function");
	await page.getByRole("button", { name: "Stop here" }).click();
	await page.getByRole("button", { name: "End this attempt" }).click();
	await expect(page.getByText("Stopped at level 1 of 3")).toBeVisible();
	await page.getByRole("tab", { name: "One good solution" }).click();
	await expect(page.getByRole("tabpanel")).toContainText("class Cache");
	const a11y = await new AxeBuilder({ page }).analyze();
	expect(a11y.violations).toEqual([]);
});

test("the room works at this width", async ({ page }) => {
	await page.goto("/drills/bug-hunt");
	await page.getByRole("button", { name: "Start the clock" }).click();
	await page.getByRole("tab", { name: "pricing.py" }).click();
	await expect(page.getByRole("textbox", { name: "pricing.py" })).toContainText(
		"What customers pay",
	);
	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("region", { name: "Test results" }),
	).toContainText("3 of 5 tests pass");
	const wide = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(wide).toBeLessThanOrEqual(0);
	const a11y = await new AxeBuilder({ page }).analyze();
	expect(a11y.violations).toEqual([]);
});

test("hidden tests never reach the browser", async ({ page }) => {
	const bodies: string[] = [];
	page.on("response", async (r) => {
		bodies.push(await r.text().catch(() => ""));
	});
	await page.goto("/drills/rate-limiter");
	await page.getByRole("button", { name: "Start the clock" }).click();
	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("region", { name: "Test results" }),
	).toContainText("keys do not share");
	const sent = bodies.join("\n");
	expect(sent).not.toContain("Fixed windows let through");
	expect(sent).not.toContain("class Limiter");
});
