import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { write } from "./editor";
import { careerOpsDir, repo, stateDir } from "./env";

// On the server of by-hand.spec.ts, because drills.spec.ts has an attempt open at
// every drill on the others. So both widths are tried here.
// Claude is replaced by packages/core/test-support/stub-claude.mjs.

const fits = async (page: Page) => {
	const wide = page.viewportSize() ?? { width: 1280, height: 720 };
	await page.setViewportSize({ width: 390, height: 844 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		),
	).toBeLessThanOrEqual(0);
	await page.setViewportSize(wide);
	await page.evaluate(() =>
		// One that is cut off counts as finished, too.
		Promise.allSettled(document.getAnimations().map((a) => a.finished)),
	);
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(
		violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`),
	).toEqual([]);
};
const begin = async (page: Page, drill: string) => {
	await page.goto(`/drills/${drill}`);
	await page.getByRole("button", { name: "Start with an assistant" }).click();
	await page.getByRole("tab", { name: "Assistant" }).click();
};
const box = (page: Page) =>
	page.getByRole("textbox", { name: "Ask the assistant" });
const ask = async (page: Page, text: string) => {
	await box(page).fill(text);
	await page.getByRole("button", { name: "Ask", exact: true }).click();
};
const talk = (page: Page) => page.getByRole("region", { name: "Conversation" });
const editor = (page: Page) =>
	page.getByRole("textbox", { name: "solution.py" });
const logOf = (project: string, page: Page) => {
	const id = page.url().split("/").at(-1) ?? "";
	return JSON.parse(
		readFileSync(
			join(stateDir(project), "attempts", id, "assistant.json"),
			"utf8",
		),
	).events;
};

test("a drill with an assistant: ask, apply, test, and see how it was used", async ({
	page,
}, info) => {
	await begin(page, "text-store");
	await expect(talk(page)).toContainText("not the task or the tests");
	await fits(page);
	await ask(page, "Return the number of arguments for each command.");
	await expect(talk(page)).toContainText(
		"I count the arguments (with your code)",
	);
	await expect(box(page)).toHaveValue("");
	await expect(talk(page)).toContainText("Return the number of arguments");

	const apply = talk(page).getByRole("button", { name: "Apply" });
	await apply.click();
	await expect(editor(page)).toContainText("results.append(len(args))");
	// Still the same button, so the keyboard stays where it was.
	const applied = talk(page).getByRole("button", { name: "Applied" });
	await expect(applied).toBeFocused();
	await fits(page);
	await expect
		.poll(() =>
			logOf(info.project.name, page).map((e: { type: string }) => e.type),
		)
		.toEqual(["prompt", "reply", "accept"]);

	// It is one step back, and can be applied again.
	await editor(page).press("ControlOrMeta+z");
	await expect(editor(page)).toContainText("results.append(None)");
	await talk(page).getByRole("button", { name: "Apply again" }).click();
	await expect(editor(page)).toContainText("results.append(len(args))");

	await page.getByRole("button", { name: "Run the tests" }).click();
	await expect(
		page.getByRole("region", { name: "Test results" }),
	).toBeVisible();
	await ask(page, "Why is that?");
	await expect(talk(page)).toContainText(
		"Because each command needs one result.",
	);
	// Everything is still there after a reload.
	await page.reload();
	await page.getByRole("tab", { name: "Assistant" }).click();
	await expect(talk(page)).toContainText("Why is that?");
	await expect(applied).toBeVisible();

	await page.getByRole("button", { name: "Stop here" }).click();
	await page.getByRole("button", { name: "End this attempt" }).click();
	const used = page.getByRole("region", { name: "Your assistant" });
	await expect(used).toContainText("You asked 2 times");
	await expect(used).toContainText(
		"1 proposed, 1 applied, 1 of them followed by a test run",
	);
	await expect(used).toContainText(
		"You changed the code yourself after 1 of 1 applied",
	);
	await expect(used).toContainText(
		"1 new at the end, 1 of them written by the assistant.",
	);
	await used.getByRole("button", { name: "Review how I used it" }).click();
	await expect(used).toContainText("Checks what comes back");
	await expect(used).toContainText(
		"“Return the number of arguments”, question 1",
	);
	await expect(used).not.toContainText("do the whole thing");
	await expect(used).toContainText("Say how you will check it");
	await used.getByText("What was said").click();
	await expect(used).toContainText("You asked");
	await expect(used.getByRole("button", { name: /^Appl/ })).toHaveCount(0);
	await fits(page);

	// It says nothing about doing the drill alone.
	await page.getByRole("link", { name: "Practise it again" }).click();
	await expect(
		page.getByRole("link", { name: /with an assistant/ }),
	).toBeVisible();
	await page.goto("/drills");
	const entry = page.getByRole("link", { name: /^Store that saves to text/ });
	await expect(entry).toContainText("3 levels");
	await expect(entry).not.toContainText("Last practised");
});

test("the assistant sees the code as it is, and a change that no longer fits says so", async ({
	page,
}) => {
	await begin(page, "file-system");
	await ask(page, "Count them.");
	await expect(talk(page).getByRole("button", { name: "Apply" })).toBeEnabled();
	await write(editor(page), "def simulate(commands):\n    return []\n");
	await expect(talk(page)).toContainText("not in your code any more");
	await talk(page)
		.getByRole("button", { name: "Apply" })
		.click({ force: true });
	await expect(editor(page)).toContainText("return []");
	// The code changed, so it is sent again.
	await ask(page, "And now?");
	await expect(talk(page).getByText("(with your code)")).toHaveCount(2);
	await ask(page, "Once more.");
	await expect(talk(page).getByText("(without your code)")).toHaveCount(1);
});

test("an answer goes on behind the task and over a reload", async ({
	page,
}) => {
	await begin(page, "ip-ranges");
	await ask(page, "Take your time.");
	await expect(talk(page)).toContainText("Answering");
	await page.getByRole("tab", { name: "Task" }).click();
	await expect(page.getByRole("region", { name: "Brief" })).toBeVisible();
	await page.getByRole("tab", { name: "Assistant" }).click();
	await expect(talk(page)).toContainText("Answering");
	await page.reload();
	await page.getByRole("tab", { name: "Assistant" }).click();
	await expect(talk(page)).toContainText("Answering");
	await expect(talk(page)).toContainText("I count the arguments");
	await expect(talk(page)).not.toContainText("Answering");
});

test("a question that fails stays in its box", async ({ page }) => {
	await begin(page, "crawler");
	await box(page).fill("Count them.");
	await page.route("**/_serverFn/**", (r) =>
		r.request().method() === "POST" ? r.abort() : r.continue(),
	);
	await page.getByRole("button", { name: "Ask", exact: true }).click();
	await expect(page.getByRole("alert")).toContainText("is not running");
	await expect(box(page)).toHaveValue("Count them.");
	await page.unroute("**/_serverFn/**");
	await box(page).press("ControlOrMeta+Enter");
	await expect(talk(page)).toContainText("I count the arguments");

	// When only the connection breaks, the answer still arrives.
	await page.route("**/_serverFn/**", async (r) => {
		if (!r.request().postData()?.includes("Take your time")) {
			return r.continue();
		}
		void r.fetch().catch(() => {});
		await page.waitForTimeout(500);
		await r.abort();
	});
	await ask(page, "Take your time.");
	await expect(page.getByRole("alert")).toContainText("is not running");
	await expect(talk(page).getByText("I count the arguments")).toHaveCount(2);
	await expect(page.getByRole("alert")).toHaveCount(0);
	await expect(box(page)).toHaveValue("");
});

test("a drill alone has no assistant", async ({ page }) => {
	await page.goto("/drills/bank-ledger");
	await page.getByRole("button", { name: "Start the clock" }).click();
	await expect(page.getByRole("region", { name: "Brief" })).toBeVisible();
	await expect(page.getByRole("tab", { name: "Assistant" })).toHaveCount(0);
});

const count = async (page: Page, text: string, file = "solution.py") =>
	((await page.getByRole("textbox", { name: file }).textContent()) ?? "").split(
		text,
	).length - 1;

test("what only adds code is applied once, and again after it was undone", async ({
	page,
}) => {
	await begin(page, "kv-store");
	await ask(page, "Add a store.");
	const buttons = talk(page).getByRole("button", { name: /^Appl/ });
	await expect(buttons).toHaveCount(2);
	const at = () => talk(page).evaluate((e) => e.scrollTop);
	await talk(page).evaluate((e) => {
		e.scrollTop = 0;
	});
	const before = await at();
	await buttons.first().dblclick();
	await expect(buttons.first()).toHaveText("Applied");
	// What was just applied stays in view.
	await page.waitForTimeout(500);
	expect(await at()).toBe(before);
	await buttons.last().dblclick();
	await expect(buttons.last()).toHaveText("Applied");
	expect(await count(page, "store = {}")).toBe(1);
	expect(await count(page, "class Node")).toBe(1);

	await editor(page).press("ControlOrMeta+z");
	await expect(buttons.last()).toHaveText("Apply again");
	await expect(buttons.first()).toHaveText("Applied");
	await buttons.last().click();
	expect(await count(page, "class Node")).toBe(1);
	// Edited a little, it is still there.
	await editor(page).press("ControlOrMeta+End");
	await editor(page).press("ArrowUp");
	await editor(page).press("End");
	await editor(page).pressSequentially("  # later");
	await expect(editor(page)).toContainText("pass  # later");
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await expect(buttons.last()).toHaveText("Applied");
});

test("a change goes into the file it is for", async ({ page }) => {
	await begin(page, "bug-hunt");
	await ask(page, "Add a step.");
	const buttons = talk(page).getByRole("button", { name: /^Appl/ });
	await buttons.first().click();
	await expect(page.getByRole("tab", { name: "times.py" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	expect(await count(page, "step: int", "times.py")).toBe(1);
	// The second one says no name, so it is for the same file.
	await buttons.last().click();
	await expect(page.getByRole("textbox", { name: "times.py" })).toContainText(
		"class Node",
	);
});

test("a change that could not be told at once is still counted", async ({
	page,
}, info) => {
	await begin(page, "rate-limiter");
	await ask(page, "Count them.");
	const apply = talk(page).getByRole("button", { name: /^Appl/ });
	await expect(apply).toBeVisible();
	let refused = 0;
	await page.route("**/_serverFn/**", (r) =>
		r.request().method() === "POST" && refused++ === 0
			? r.abort()
			: r.continue(),
	);
	await apply.click();
	await expect(apply).toHaveText("Applied");
	// Written before it is told, which is not part of the change.
	await editor(page).press("ControlOrMeta+End");
	await editor(page).pressSequentially("mine = 1");
	await expect
		.poll(() => logOf(info.project.name, page).at(-1).type, { timeout: 9000 })
		.toBe("accept");
	expect(refused).toBeGreaterThan(1);
	const told = logOf(info.project.name, page).at(-1).files["solution.py"];
	expect(told).toContain("len(args)");
	expect(told).not.toContain("mine");
	await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the next question can be written while the last one is answered", async ({
	page,
}) => {
	await begin(page, "drop-game");
	await ask(page, "Take your time.");
	await expect(talk(page)).toContainText("Take your time.");
	await expect(box(page)).toHaveValue("");
	await box(page).fill("def f():\n    return 1");
	await expect(talk(page)).toContainText("I count the arguments");
	await expect(box(page)).toHaveValue("def f():\n    return 1");
	await page.getByRole("button", { name: "Ask", exact: true }).click();
	// Code in a question keeps its indentation.
	await expect(talk(page).getByText("return 1")).toHaveCSS(
		"white-space-collapse",
		"preserve",
	);
	await expect(talk(page).getByText("I count the arguments")).toHaveCount(2);

	await ask(page, "Take your time again.");
	await page.reload();
	await page.getByRole("tab", { name: "Assistant" }).click();
	await expect(talk(page)).toContainText("Answering");
	await expect(talk(page).getByText("I count the arguments")).toHaveCount(3);
	await expect(box(page)).toHaveValue("");
});

test("a passed level does not take a question away, and a poor review counts", async ({
	page,
}, info) => {
	await begin(page, "batch-pipeline");
	await ask(page, "Do it all for me.");
	await expect(talk(page)).toContainText("I count the arguments");
	await write(
		editor(page),
		readFileSync(repo("drills/batch-pipeline/reference/solution.py"), "utf8"),
	);
	const run = page.getByRole("button", { name: "Run the tests" });
	await run.click();
	await box(page).fill("And what about");
	await expect(page.getByText("Level 2 of")).toBeVisible();
	await box(page).pressSequentially(" this?");
	await expect(box(page)).toHaveValue("And what about this?");
	// Shown only where the task is not in view.
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole("button", { name: "Read it before you type" }).click();
	await expect(page.getByRole("region", { name: "Brief" })).toBeFocused();

	const used = page.getByRole("region", { name: "Your assistant" });
	for (let level = 2; level < 9 && !(await used.isVisible()); level++) {
		await run.click();
		await expect(
			page
				.getByText(`Level ${level + 1} of`)
				.or(used)
				.first(),
		).toBeVisible();
	}
	const rating = () =>
		JSON.parse(
			readFileSync(
				join(careerOpsDir(info.project.name), "interview-prep/progress.json"),
				"utf8",
			),
		).items["assisted:batch-pipeline"].history[0].rating;
	await expect.poll(rating).toBe("easy");
	await used.getByRole("button", { name: "Review how I used it" }).click();
	await expect(used).toContainText("Missing");
	await expect.poll(rating).toBe("good");
});

test("an applied change survives a reload while the server is away", async ({
	page,
}, info) => {
	await begin(page, "api-client");
	await ask(page, "Add a store.");
	const last = talk(page).getByRole("button", { name: /^Appl/ }).last();
	await expect(last).toBeVisible();
	await page.route("**/_serverFn/**", (r) =>
		r.request().method() === "POST" ? r.abort() : r.continue(),
	);
	await last.click();
	await expect(page.getByText("Not saved. Trying again")).toBeVisible();
	await page.unroute("**/_serverFn/**");
	await page.reload();
	await page.getByRole("tab", { name: "Assistant" }).click();
	await expect(last).toHaveText("Applied");
	expect(await count(page, "class Node")).toBe(1);
	await expect
		.poll(() => logOf(info.project.name, page).at(-1).type)
		.toBe("accept");
});
