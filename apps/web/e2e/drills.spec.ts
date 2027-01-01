import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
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
	await expect(page.getByRole("main").getByRole("status")).toContainText(
		"Level 1 passed",
	);
	// The new brief is in view, or one button away on a phone.
	const read = page.getByRole("button", { name: "Read it before you type" });
	if (await read.isVisible()) await read.click();
	await expect(
		page.getByRole("heading", { name: "Level 2: Values at a time" }),
	).toBeInViewport();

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
	// A double click is one decision, and ending takes two.
	await page.getByRole("button", { name: "Stop here" }).dblclick();
	await expect(page.getByRole("button", { name: "Stop here" })).toBeVisible();
	await page.getByRole("button", { name: "Stop here" }).click();
	await page.getByRole("button", { name: "Keep going" }).click();
	await page.getByRole("button", { name: "Stop here" }).click();
	await page.getByRole("button", { name: "End this attempt" }).click();
	await expect(page.getByText("Stopped at level 1 of 3")).toBeVisible();
	await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	await expect(
		page.getByRole("status").filter({ hasText: "The attempt is over" }),
	).toHaveCount(1);
	await page.getByRole("button", { name: "Review my code" }).click();
	const review = page.getByRole("region", { name: "Review", exact: true });
	await expect(review).toContainText("About this: Ready for the next level.");
	await expect(review).toContainText("solution.py, line 1");
	await expect(review).toContainText("# my draft");
	await expect(review).toContainText("before the first loop");
	await expect(review).not.toContainText("9000");
	expect(
		await review.evaluate((el) => el.contains(document.activeElement)),
	).toBe(true);
	await page.reload();
	await expect(review).toContainText("# my draft");
	await expect(
		page.getByRole("button", { name: "Review it again" }),
	).toBeVisible();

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
	// From the keyboard: focus stays, and the result is read out.
	const run = page.getByRole("button", { name: "Run the tests" });
	await run.focus();
	await page.keyboard.press("Enter");
	await expect(
		page.getByRole("status").filter({ hasText: /^3 of 5 tests pass/ }),
	).toHaveCount(1);
	await expect(run).toBeFocused();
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

test.describe("the code is never lost", () => {
	// Some of these share a drill, so they run one after the other.
	test.describe.configure({ mode: "default" });

	const draft = (project: string, drill: string) => {
		const attempts = join(stateDir(project), "attempts");
		const id = readdirSync(attempts).find((d) => d.startsWith(drill)) ?? "";
		return readFileSync(join(attempts, id, "files/solution.py"), "utf8");
	};

	test("leaving and coming back opens the newest code and the true time", async ({
		page,
	}, info) => {
		await page.goto("/drills/bank-ledger");
		await page.getByRole("button", { name: "Start the clock" }).click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await editor.fill("# version one\n");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		await page.waitForTimeout(3000);
		await editor.fill("# version two\n");
		// Leaves before the pause after which the code is saved.
		// On a phone every way to practise shares one tab.
		const place = info.project.name === "mobile" ? "Practice" : "Drills";
		await page.getByRole("link", { name: place }).first().click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(place);
		await page.goBack();
		await expect(editor).toContainText("# version two");
		await expect(page.getByRole("timer")).toContainText(/0:0[3-9]|0:1/);
		await editor.press("End");
		await editor.pressSequentially("x");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		expect(draft(info.project.name, "bank-ledger")).toContain("# version two");
	});

	test("a failed save is tried again, also after leaving", async ({
		page,
	}, info) => {
		await page.goto("/drills/ip-ranges");
		await page.getByRole("button", { name: "Start the clock" }).click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		await page.route("**/_serverFn/**", (r) =>
			r.request().method() === "POST" ? r.abort() : r.continue(),
		);
		await editor.fill("# kept\n");
		await expect(page.getByText(/Not saved/)).toBeVisible();
		await page.unroute("**/_serverFn/**");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible({
			timeout: 10_000,
		});
		expect(draft(info.project.name, "ip-ranges")).toBe("# kept\n");
	});

	test("an older tab cannot replace newer code", async ({
		page,
		context,
	}, info) => {
		await page.goto("/drills/drop-game");
		await page.getByRole("button", { name: "Start the clock" }).click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		const second = await context.newPage();
		await second.goto(page.url());
		const other = second.getByRole("textbox", { name: "solution.py" });
		await expect(other).toBeVisible();
		await editor.fill("# newer work\n");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		await other.fill("# old tab\n");
		await expect(second.getByRole("alert")).toContainText("another tab");
		expect(draft(info.project.name, "drop-game")).toBe("# newer work\n");
		await second.getByRole("button", { name: "Use the newest code" }).click();
		await expect(other).toContainText("# newer work");
	});

	test("reloading right after typing keeps the text", async ({ page }) => {
		await page.goto("/drills/api-client");
		await page.getByRole("button", { name: "Start the clock" }).click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await editor.fill("# just typed\n");
		await page.reload();
		await expect(editor).toContainText("# just typed");
	});

	test("an attempt does not end before the last code is saved", async ({
		page,
	}, info) => {
		await page.goto("/drills/crawler");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await editor.fill("# saved first\n");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		await page.route("**/_serverFn/**", (r) =>
			r.request().postData()?.includes("last work") ? r.abort() : r.continue(),
		);
		await editor.fill("# last work\n");
		await expect(page.getByText(/Not saved/)).toBeVisible();
		await page.getByRole("button", { name: "Stop here" }).click();
		await page.getByRole("button", { name: "End this attempt" }).click();
		await expect(page.getByRole("alert")).toContainText("is not saved yet");
		await expect(editor).toContainText("# last work");
		await page.unroute("**/_serverFn/**");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible({
			timeout: 10_000,
		});
		await page.getByRole("button", { name: "End this attempt" }).click();
		await expect(page.getByText("Stopped at level 1")).toBeVisible();
		expect(draft(info.project.name, "crawler")).toBe("# last work\n");
	});

	test("code sent with a run that failed is saved afterwards", async ({
		page,
	}, info) => {
		await page.goto("/drills/file-system");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		await page.route("**/_serverFn/**", (r) =>
			r.request().method() === "POST" ? r.abort() : r.continue(),
		);
		await editor.fill("# with a run\n");
		await page.getByRole("button", { name: "Run the tests" }).click();
		await expect(page.getByText(/Not saved/)).toBeVisible();
		await page.unroute("**/_serverFn/**");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible({
			timeout: 10_000,
		});
		expect(draft(info.project.name, "file-system")).toBe("# with a run\n");
	});

	test("an older tab that runs the tests is offered the newest code", async ({
		page,
		context,
	}) => {
		await page.goto("/drills/file-system");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		const second = await context.newPage();
		await second.goto(page.url());
		await expect(
			second.getByRole("textbox", { name: "solution.py" }),
		).toBeVisible();
		await editor.fill("# newer work\n");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		await second.getByRole("button", { name: "Run the tests" }).click();
		await expect(second.getByRole("alert")).toContainText("another tab");
		await second.getByRole("button", { name: "Use the newest code" }).click();
		await expect(
			second.getByRole("textbox", { name: "solution.py" }),
		).toContainText("# newer work");
	});

	test("code typed while the server was away survives moving around and closing", async ({
		page,
		context,
	}) => {
		await page.goto("/drills/crawler");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		const url = page.url();
		const blocked = (r: Route) =>
			r.request().method() === "POST" ? r.abort() : r.continue();
		await context.route("**/_serverFn/**", blocked);
		await editor.fill("# typed offline\n");
		await expect(page.getByText(/Not saved/)).toBeVisible();
		await page.getByRole("link", { name: "Stories" }).first().click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stories");
		const [first, second] = [await context.newPage(), await context.newPage()];
		await page.close();

		// Two tabs at once, as when a browser restores its windows.
		await Promise.all([first.goto(url), second.goto(url)]);
		const box = (p: Page) => p.getByRole("textbox", { name: "solution.py" });
		await expect(box(first)).toContainText("# typed offline");
		await expect(box(second)).toContainText("# typed offline");
		await context.unroute("**/_serverFn/**", blocked);
		// One of them goes on, the other is told.
		const refused = (p: Page) =>
			p.getByRole("button", { name: "Use the newest code" });
		await expect
			.poll(
				async () =>
					(await refused(first).count()) + (await refused(second).count()),
				{ timeout: 10_000 },
			)
			.toBe(1);
	});

	test("a tab that goes on with a copy cannot replace what came after it", async ({
		page,
		context,
	}, info) => {
		await page.goto("/drills/crawler");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const box = (p: Page) => p.getByRole("textbox", { name: "solution.py" });
		await expect(box(page)).toBeVisible();
		const blocked = (r: Route) =>
			r.request().method() === "POST" ? r.abort() : r.continue();
		await page.route("**/_serverFn/**", blocked);
		await box(page).fill("# first\n");
		await expect(page.getByText(/Not saved/)).toBeVisible();

		const second = await context.newPage();
		await second.route("**/_serverFn/**", blocked);
		await second.goto(page.url());
		await expect(box(second)).toContainText("# first");
		await page.unroute("**/_serverFn/**", blocked);
		await box(page).fill("# first, and more\n");
		await expect(page.getByText("Saved", { exact: true })).toBeVisible();
		await second.unroute("**/_serverFn/**", blocked);
		await expect(
			second.getByRole("button", { name: "Use the newest code" }),
		).toBeVisible({ timeout: 10_000 });
		// What the first tab shows, whole. `fill` may leave an earlier line there.
		const shown = (await box(page).locator(".cm-line").allTextContents()).join(
			"\n",
		);
		expect(shown).toContain("# first, and more");
		const attempt = page.url().split("/").at(-1) ?? "";
		expect(draft(info.project.name, attempt)).toBe(shown);
	});

	test("code that could not be sent before a reload is still there", async ({
		page,
	}, info) => {
		await page.goto("/drills/file-system");
		await page
			.getByRole("button", { name: /Start the clock|Continue/ })
			.click();
		const editor = page.getByRole("textbox", { name: "solution.py" });
		await expect(editor).toBeVisible();
		// More than browsers send for a page that is closing.
		const long = `${`# ${"é123456789".repeat(40)}\n`.repeat(160)}# the end\n`;
		for (const text of ["# never sent\n", long]) {
			await page.route("**/_serverFn/**", (r) =>
				r.request().method() === "POST" ? r.abort() : r.continue(),
			);
			await editor.fill(text);
			await page.reload();
			await page.unroute("**/_serverFn/**");
			await expect
				.poll(() => draft(info.project.name, "file-system"), {
					timeout: 10_000,
				})
				.toBe(text);
		}
		await expect(editor).toContainText("123456789");
		await page.reload();
		await expect(editor).toContainText("123456789");
	});
});

test("the results can be read in a short window, and undo survives a tab switch", async ({
	page,
}, info) => {
	test.skip(info.project.name === "mobile", "the phone layout scrolls");
	await page.setViewportSize({ width: 1024, height: 600 });
	await page.goto("/drills/batch-pipeline");
	await page.getByRole("button", { name: "Start the clock" }).click();
	await page.getByRole("button", { name: "Run the tests" }).click();
	const results = page.getByRole("region", { name: "Test results" });
	await expect(results).toBeVisible();
	expect((await results.boundingBox())?.height).toBeGreaterThan(150);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollHeight - window.innerHeight,
		),
	).toBeLessThanOrEqual(0);

	await page.goto("/drills/bug-hunt");
	await page.getByRole("button", { name: /Start the clock|Continue/ }).click();
	await expect(page.getByRole("timer")).toBeVisible();
	// Before the first run the editor fills the column, so the row with the
	// button moves when the question opens. A double click still ends nothing.
	const stop = page.getByRole("button", { name: "Stop here" });
	for (const width of [1280, 1440, 1728, 1920]) {
		await page.setViewportSize({ width, height: 1000 });
		const at = await stop.boundingBox();
		const [x, y] = [
			(at?.x ?? 0) + (at?.width ?? 0) / 2,
			(at?.y ?? 0) + (at?.height ?? 0) / 2,
		];
		await page.mouse.click(x, y);
		await page.waitForTimeout(150);
		await page.mouse.click(x, y);
		await expect(page.getByRole("timer")).toBeVisible();
		const on = page.getByRole("button", { name: "Keep going" });
		if (!(await on.isVisible())) await stop.click();
		await on.focus();
		await page.keyboard.press("Enter");
		await expect(stop).toBeFocused();
	}
	const title = page.getByRole("heading", { level: 1 });
	for (const width of [320, 768, 800, 900, 1024, 1100, 1280]) {
		await page.setViewportSize({ width, height: 800 });
		const box = await title.boundingBox();
		expect(box?.width, `at ${width}`).toBeGreaterThan(200);
		expect(box?.height, `at ${width}`).toBeLessThan(110);
	}
	const first = page.getByRole("tab").first();
	const name = (await first.textContent()) ?? "";
	const editor = page.getByRole("textbox", { name });
	await editor.press("ControlOrMeta+Home");
	await editor.pressSequentially("# oops");
	await page.getByRole("tab").nth(1).click();
	await first.click();
	await expect(editor).toContainText("# oops");
	await editor.press("ControlOrMeta+z");
	await expect(editor).not.toContainText("# oops");
});
