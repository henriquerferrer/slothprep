import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parseSession } from "@slothprep/core/sessions";
import { careerOpsDir } from "./env";

// Claude is replaced by packages/core/test-support/stub-claude.mjs.

const fits = async (page: Page) => {
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		),
	).toBeLessThanOrEqual(0);
	// A button that is still changing its colour has the wrong contrast.
	await page.evaluate(() =>
		Promise.all(document.getAnimations().map((a) => a.finished)),
	);
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(
		violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`),
	).toEqual([]);
};
const step = (page: Page) => page.getByRole("heading", { level: 1 });
const box = (page: Page) => page.getByLabel("What you would say");
const review = (page: Page) =>
	page.getByRole("button", { name: "Have it reviewed" });
const sessionOf = (project: string, page: Page) => {
	const id = decodeURIComponent(page.url().split("/").at(-1) ?? "");
	return parseSession(
		readFileSync(
			join(careerOpsDir(project), "interview-prep/sessions", `${id}.md`),
			"utf8",
		),
	);
};

test("a design goes step by step, each after a review, and is scored", async ({
	page,
}, info) => {
	await page.goto("/design");
	await fits(page);
	await page.getByRole("radio", { name: /^Webhook delivery/ }).check();
	await page.getByRole("button", { name: "Start the design" }).click();
	await expect(page).toHaveURL(/\/design\/[0-9a-f-]{36}$/);
	await expect(page.getByText("tells customers' servers")).toBeVisible();

	await expect(step(page)).toHaveText("Requirements");
	const steps = page.getByRole("list", { name: "Steps" });
	await expect(steps.getByRole("listitem").nth(1)).toContainText(
		"Not open yet",
	);
	await expect(page.getByRole("button", { name: /^Go on to/ })).toHaveCount(0);
	await box(page).fill("Deliver every event.");
	// Nothing is lost when the page is loaded again.
	await page.reload();
	await expect(box(page)).toHaveValue("Deliver every event.");
	await review(page).click();
	const said = page.getByRole("region", { name: "Review" });
	await expect(said).toContainText("Requirements: no numbers yet.");
	await expect(said).toContainText("What goes wrong first in “Requirements”?");
	await fits(page);

	await page.getByRole("button", { name: "Change this step" }).click();
	await expect(said).toHaveCount(0);
	await box(page).fill("Deliver every event, 2,000 a second.");
	await review(page).click();
	await page.getByLabel("Your answer").fill("A server that is down.");
	await page.getByRole("button", { name: "Go on to entities" }).click();
	await expect(step(page)).toHaveText("Entities");
	await expect(step(page)).toBeFocused();
	await expect(box(page)).toHaveValue("");

	for (const next of ["API", "high-level design"]) {
		await box(page).fill(`Something for the step before ${next}.`);
		await review(page).click();
		await page.getByRole("button", { name: `Go on to ${next}` }).click();
	}
	await expect(step(page)).toHaveText("High-level design");
	// What was written before is at hand.
	await page.getByText("What you have so far").click();
	await expect(
		page.getByText("Deliver every event, 2,000 a second."),
	).toBeVisible();
	await page
		.getByRole("textbox", { name: "Diagram" })
		.fill(
			"flowchart LR\n  api[API] -->|writes| queue[Queue]\n  cache[Cache]\n  ->",
		);
	const drawn = page.getByRole("region", { name: "On your diagram" });
	await expect(drawn).toContainText("API to Queue, writes");
	await expect(drawn).toContainText("Nothing connects to Cache.");
	await expect(drawn).toContainText("Line 4 could not be read.");
	await expect(drawn).toContainText(
		"Mermaid cannot draw this yet. Error at line 4",
	);
	await page
		.getByRole("textbox", { name: "Diagram" })
		.fill("flowchart LR\n  api[API] -->|writes| queue[Queue]\n  cache[Cache]");
	await expect(drawn).not.toContainText("could not be read");
	await expect(page.locator("main svg[id^=diagram]")).toBeVisible();
	await box(page).fill("The API writes to a queue.");
	await fits(page);
	await review(page).click();
	await expect(said).toContainText("What is Cache for?");
	await page.getByRole("button", { name: "Go on to deep dives" }).click();
	await box(page).fill("Retries with a longer wait each time.");
	await review(page).click();
	await page.getByRole("button", { name: "Finish the design" }).click();

	await expect(page).toHaveURL(/\/history\//);
	await expect(page.getByText("No hire")).toBeVisible();
	await expect(page.getByText("Requirements and scope").first()).toBeVisible();
	await expect(page.getByText("Your own part")).toHaveCount(0);
	await expect(page.locator("main svg[id^=diagram]")).toBeVisible();
	await fits(page);
	const session = sessionOf(info.project.name, page);
	expect(session).toMatchObject({
		round: "system-design",
		source: "practice",
		design: "Webhook delivery",
		questions: 5,
	});
	expect(session.turns).toHaveLength(10);
	expect(session.turns[1]?.answer).toBe("A server that is down.");
	await expect(step(page)).toHaveText("Webhook delivery, system design");
	await expect(page.getByText("There is no answer.")).toHaveCount(4);
	await expect(
		page.getByRole("link", { name: "Choose the next problem" }),
	).toHaveAttribute("href", /^\/design\?ask=Which\+result/);
	// Its levels are not mixed with those of interviews.
	await page.goto("/history");
	await expect(
		page
			.getByRole("link", { name: /^Webhook delivery, system design/ })
			.first(),
	).toBeVisible();
	const levels = page.getByRole("region", {
		name: "Levels in system design",
		exact: true,
	});
	await expect(levels).toContainText("Trade-offs");
	await expect(levels).not.toContainText("Your own part");
	await page.goto("/design");
	await expect(
		page.getByRole("radio", { name: /^Webhook delivery, last on/ }),
	).toBeVisible();
});

test("a problem of one's own can be ended early and gone on with", async ({
	page,
}, info) => {
	await page.goto("/design");
	await page.getByRole("radio", { name: "Your own problem" }).check();
	await page.getByLabel("Name of the problem").fill("Feeding a hundred cats");
	await page.getByLabel("The problem", { exact: true }).fill("Nobody waits.");
	await page.getByRole("button", { name: "Start the design" }).click();
	await expect(page.getByText("Nobody waits.")).toBeVisible();

	// Nothing was reviewed, so there is nothing to keep.
	await page.getByRole("button", { name: "End the design" }).click();
	await expect(page.getByText("nothing is kept")).toBeVisible();
	await page.getByRole("button", { name: "Keep going" }).click();
	await box(page).fill("Cats eat twice a day.");
	await review(page).click();
	await page.getByRole("button", { name: "Go on to entities" }).click();
	await expect(step(page)).toHaveText("Entities");

	await page.goto("/design");
	await page
		.getByRole("region", { name: "Not finished" })
		.getByRole("link", { name: /Feeding a hundred cats/ })
		.click();
	await expect(step(page)).toHaveText("Entities");
	await page.getByRole("button", { name: "End the design" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/history\//);
	expect(sessionOf(info.project.name, page).turns).toHaveLength(2);
	// Judged only on what was reached.
	await expect(page.getByText("Requirements and scope").first()).toBeVisible();
	await expect(page.getByText("Failure and operation")).toHaveCount(0);
	const { pathname } = new URL(page.url());
	await page.goto("/history");
	await expect(page.locator(`a[href="${pathname}"]`).first()).toBeVisible();
	await expect(
		page
			.getByRole("region", { name: "Levels in system design", exact: true })
			.locator(`a[href="${pathname}"]`),
	).toHaveCount(0);
});

test("a review that fails keeps the step", async ({ page }) => {
	await page.goto("/design");
	await page.getByRole("button", { name: "Start the design" }).click();
	await box(page).fill("One thing.");
	await page.route("**/_serverFn/**", (r) =>
		r.request().method() === "POST" ? r.abort() : r.continue(),
	);
	await review(page).click();
	await expect(page.getByRole("alert")).toContainText("is not running");
	await expect(box(page)).toHaveValue("One thing.");
	// The focus stays where the step was sent from.
	await expect(review(page)).toBeFocused();
	const again = page.waitForRequest((r) =>
		Boolean(r.postData()?.includes("One thing.")),
	);
	await box(page).press("ControlOrMeta+Enter");
	await again;
	await expect(box(page)).toBeEnabled();
	await expect(box(page)).toBeFocused();
	await page.unroute("**/_serverFn/**");
	await review(page).click();
	await expect(page.getByRole("region", { name: "Review" })).toBeVisible();
});

const begin = async (page: Page, name: string) => {
	await page.goto("/design");
	await page.getByRole("radio", { name: "Your own problem" }).check();
	await page.getByLabel("Name of the problem").fill(name);
	await page.getByLabel("The problem", { exact: true }).fill("Keep it small.");
	await page.getByRole("button", { name: "Start the design" }).click();
	await expect(step(page)).toHaveText("Requirements");
};
const listed = (page: Page, name: string) =>
	page
		.getByRole("region", { name: "Not finished" })
		.getByRole("link", { name: new RegExp(name) });

test("the focus goes where the work goes on", async ({ page }) => {
	await begin(page, "Where the focus is");
	await box(page).fill("One thing.");
	await review(page).click();
	await expect(page.getByRole("heading", { name: "Review" })).toBeFocused();
	await page.getByRole("button", { name: "Change this step" }).click();
	await expect(box(page)).toBeFocused();
	const end = page.getByRole("button", { name: "End the design" });
	await end.click();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Keep going" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(end).toBeFocused();
});

test("ending keeps the reply that was being written and the version that was reviewed", async ({
	page,
}, info) => {
	await begin(page, "Ending in the middle");
	await box(page).fill("The first version.");
	await review(page).click();
	await page.getByLabel("Your answer").fill("Because it is small.");
	await page.getByRole("button", { name: "Change this step" }).click();
	await box(page).fill("The second version, not reviewed.");
	await page.getByRole("button", { name: "End the design" }).click();
	await expect(
		page.getByText("the version that was reviewed counts"),
	).toBeVisible();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/history\//);
	expect(sessionOf(info.project.name, page).turns.map((t) => t.answer)).toEqual(
		["The first version.", "Because it is small."],
	);
});

test("a reply that was not sent is saved when the design is ended", async ({
	page,
}, info) => {
	await begin(page, "A reply at the end");
	await box(page).fill("One version.");
	await review(page).click();
	await page.getByLabel("Your answer").fill("Not sent yet.");
	await page.getByRole("button", { name: "End the design" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/history\//);
	expect(sessionOf(info.project.name, page).turns[1]?.answer).toBe(
		"Not sent yet.",
	);
});

test("a reply does not stay under another question", async ({ page }) => {
	await begin(page, "Two questions");
	await box(page).fill("One thing.");
	await review(page).click();
	await page.getByLabel("Your answer").fill("To the first question.");
	await page.getByRole("button", { name: "Change this step" }).click();
	await box(page).fill("One thing, now with numbers.");
	await review(page).click();
	await expect(page.getByText("Where do the numbers come from?")).toBeVisible();
	await expect(page.getByLabel("Your answer")).toHaveValue("");
});

test("a review goes on while the page is loaded again", async ({ page }) => {
	await begin(page, "Loaded again");
	await box(page).fill("Take your time.");
	await review(page).click();
	const reading = page.getByRole("button", { name: "Reading your step" });
	await expect(reading).toBeVisible();
	// The server has it as soon as the step is in its file.
	await page.waitForTimeout(700);
	await page.reload();
	await expect(reading).toBeDisabled();
	await expect(box(page)).toBeDisabled();
	await expect(page.getByRole("region", { name: "Review" })).toContainText(
		"What goes wrong first",
	);
});

test("what was only written is found again, until it is ended", async ({
	page,
}) => {
	await begin(page, "Only written");
	await page.goto("/design");
	await expect(step(page)).toHaveText("System design");
	await expect(listed(page, "Only written")).toHaveCount(0);
	await page.goBack();
	const told = page.waitForResponse((r) => r.request().method() === "POST");
	await box(page).fill("A start.");
	await told;
	await page.goto("/design");
	await listed(page, "Only written").click();
	await expect(box(page)).toHaveValue("A start.");
	await page.getByRole("button", { name: "End the design" }).click();
	await page.getByRole("button", { name: "End it now" }).click();
	await expect(page).toHaveURL(/\/design$/);
	await expect(listed(page, "Only written")).toHaveCount(0);
});

test("two tabs with the same step show the same text", async ({
	page,
	context,
}) => {
	await begin(page, "Two tabs");
	const other = await context.newPage();
	await other.goto(page.url());
	await expect(box(other)).toBeEnabled();
	await box(page).fill("From the first tab.");
	await expect(box(other)).toHaveValue("From the first tab.");
	await review(page).click();
	await page.getByRole("button", { name: "Go on to entities" }).click();
	await box(page).fill("Things.");
	// The tab that stayed behind does not write over the next step.
	await box(other).fill("Late.");
	await page.reload();
	await expect(box(page)).toHaveValue("Things.");
	await other.close();
});

test("a picture in a diagram is not fetched from another address", async ({
	page,
}) => {
	let fetched = 0;
	await page.route("**/*.example/**", (r) => {
		fetched++;
		return r.abort();
	});
	await begin(page, "A picture");
	for (const next of ["entities", "API", "high-level design"]) {
		await box(page).fill("Something.");
		await review(page).click();
		await page.getByRole("button", { name: `Go on to ${next}` }).click();
	}
	const diagram = page.getByRole("textbox", { name: "Diagram" });
	const drawn = page.getByRole("region", { name: "On your diagram" });
	await diagram.fill("flowchart LR\n  a[One] --> b[Two]");
	await expect(drawn.locator("svg[id^=diagram]")).toBeVisible();
	await diagram.fill(
		'flowchart LR\n  a@{ img: "https://pictures.example/a.png", label: "One" } --> b[Two]',
	);
	// It is drawn, with an empty place for the picture.
	await expect(drawn.locator("svg[id^=diagram] image")).toBeAttached();
	await page.waitForTimeout(500);
	expect(fetched).toBe(0);
});

test("the page says every 20 seconds that it is open", async ({ page }) => {
	await page.clock.install();
	await begin(page, "Signs of life");
	await expect(box(page)).toBeEnabled();
	let beats = 0;
	page.on("request", (r) => {
		if (r.method() === "POST" && r.postData()?.includes("touched")) beats++;
	});
	await page.clock.runFor(61_000);
	// Time is only counted while it does: 90 seconds of silence mean closed.
	await expect.poll(() => beats).toBe(3);
});

test("a late sign of life does not take a review away", async ({ page }) => {
	await begin(page, "A late answer");
	let release = () => {};
	const held = new Promise<void>((done) => {
		release = done;
	});
	let holding = false;
	await page.route("**/_serverFn/**", async (r) => {
		const beat = r.request().postData()?.includes("touched");
		if (!beat || holding) return r.continue();
		holding = true;
		const response = await r.fetch();
		await held;
		await r.fulfill({ response });
	});
	await box(page).fill("One thing.");
	await expect.poll(() => holding).toBe(true);
	await review(page).click();
	const said = page.getByRole("region", { name: "Review" });
	await expect(said).toBeVisible();
	release();
	await page.waitForTimeout(500);
	await expect(said).toBeVisible();
});

test("text from another tab is not written back", async ({ page, context }) => {
	await begin(page, "A slow tab");
	const other = await context.newPage();
	await other.goto(page.url());
	await expect(box(other)).toBeEnabled();
	await other.evaluate(() => {
		const save = Storage.prototype.setItem;
		const wrote: string[] = [];
		Object.assign(window, { wrote });
		Storage.prototype.setItem = function (key, value) {
			if (key.startsWith("design-")) wrote.push(value);
			save.call(this, key, value);
		};
	});
	await box(page).pressSequentially("Every event.");
	await expect(box(other)).toHaveValue("Every event.");
	expect(
		await other.evaluate(
			() => (window as unknown as { wrote: string[] }).wrote,
		),
	).toEqual([]);
	await other.close();
});

test("changing a step starts from what was reviewed", async ({
	page,
	browser,
}) => {
	await begin(page, "Two browsers");
	await box(page).fill("Old words.");
	const second = await browser.newContext();
	const phone = await second.newPage();
	await phone.goto(page.url());
	await box(phone).fill("New words.");
	await review(phone).click();
	await expect(phone.getByRole("region", { name: "Review" })).toBeVisible();
	await second.close();
	await page.reload();
	await expect(page.getByText("New words.")).toBeVisible();
	await page.getByRole("button", { name: "Change this step" }).click();
	await expect(box(page)).toHaveValue("New words.");
});

test("a link in a diagram is only drawn", async ({ page }) => {
	await begin(page, "A link");
	for (const next of ["entities", "API", "high-level design"]) {
		await box(page).fill("Something.");
		await review(page).click();
		await page.getByRole("button", { name: `Go on to ${next}` }).click();
	}
	await page
		.getByRole("textbox", { name: "Diagram" })
		.fill(
			'flowchart LR\n  a[One] --> b[Two]\n  click a "https://link.example/" _self',
		);
	const drawn = page.getByRole("region", { name: "On your diagram" });
	await expect(drawn.locator("svg[id^=diagram]")).toContainText("One");
	await expect(drawn.locator("a")).toHaveCount(0);
});
