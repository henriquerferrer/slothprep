import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parsePlan, planPath } from "@slothprep/core/plan";
import { careerOpsDir } from "./env";

// Claude is replaced by packages/core/test-support/stub-claude.mjs. It calls a
// telling complete from twelve words on.

test.describe.configure({ mode: "default" });

const SLUG = "northwind-robotics-senior-platform-engineer";
const STORY = "the-queue-that-ate-tuesday";
const FULL =
	"We lost 0.5% of our updates, so I added a ledger and got to zero across 14 million messages.";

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

const historyOf = (project: string, story: string) => {
	const path = join(careerOpsDir(project), "interview-prep/progress.json");
	if (!existsSync(path)) return [];
	return (
		JSON.parse(readFileSync(path, "utf8")).items[`story:${story}`]?.history ??
		[]
	);
};

test("a company plan is made, kept and practised from", async ({
	page,
}, info) => {
	await page.goto(`/companies/${SLUG}`);
	const plan = page.getByRole("region", { name: "Plan", exact: true });
	await plan.getByRole("button", { name: /^Make (a|the) plan/ }).click();
	await expect(plan.getByText("Delivery guarantees")).toBeVisible();
	// Focus stays here although the button went away.
	expect(await plan.evaluate((el) => el.contains(document.activeElement))).toBe(
		true,
	);
	await expect(plan).toContainText("Go deep");
	await expect(plan).toContainText("A gap to close");
	// The stub used a claim this user took back.
	await expect(plan).toContainText("1 line was left out");
	await expect(plan).not.toContainText("I designed the original queue");

	const made = plan.getByRole("listitem").filter({
		hasText: "How do you decide what to measure first?",
	});
	await expect(made).toContainText("Inferred");
	await expect(made).toContainText("Tests ownership");
	await made.getByText("What a good answer has").click();
	await expect(made).toContainText("Starts from a decision");
	await fits(page);

	const saved = parsePlan(
		readFileSync(join(careerOpsDir(info.project.name), planPath(SLUG)), "utf8"),
	);
	expect(saved.questions).toHaveLength(2);
	await page.reload();
	await expect(plan.getByText("Delivery guarantees")).toBeVisible();

	await made.getByRole("link", { name: /Practise/ }).click();
	await expect(page.getByLabel("Questions it must ask")).toHaveValue(
		"How do you decide what to measure first?",
	);
	await expect(page.getByLabel("Company")).toHaveValue(SLUG);
	await page.getByRole("button", { name: "Start the interview" }).click();
	await expect(page.getByLabel("Your answer")).toBeEnabled();
});

const start = async (page: Page, mode: string) => {
	await page.goto(`/rehearse?story=${STORY}`);
	await page.getByRole("radio", { name: mode }).check();
	await page.getByRole("button", { name: "Start" }).click();
	await expect(page.getByLabel("Tell it")).toBeVisible();
};

for (const mode of ["From memory", "In one minute", "For another question"]) {
	test(`a story can be told: ${mode}`, async ({ page }, info) => {
		await start(page, mode);
		// The story itself stays out of sight until it has been told.
		await expect(page.getByText("added a ledger")).toHaveCount(0);
		await page.getByLabel("Tell it").fill("There was a queue.");
		await page.getByRole("button", { name: "Check it" }).click();
		const result = page.getByRole("region", { name: "How it went" });
		await expect(result).toContainText("What you did");
		await expect(result).toContainText("14 million");
		await expect(result).toContainText("Say the number before you explain it.");
		await fits(page);

		const before = historyOf(info.project.name, STORY).length;
		await page.getByRole("button", { name: "Tell it again" }).click();
		await page.getByLabel("Tell it").fill(FULL);
		await page.getByRole("button", { name: "Check it" }).click();
		await expect(result).toContainText("Nothing that matters");
		await expect(result).not.toContainText(/designed the original queue/i);
		await expect(result).toContainText("a claim you took back");
		await expect(result).toContainText(/Comes back on/);
		await expect
			.poll(() => historyOf(info.project.name, STORY).length)
			.toBeGreaterThan(before);
	});
}

test("a sceptic asks something new each time", async ({ page }) => {
	await start(page, "Against a sceptic");
	await expect(page.getByRole("heading", { level: 1 })).toContainText("(1)");
	await page.getByLabel("Tell it").fill(FULL);
	await page.reload();
	// The same challenge and the same words, not a new call.
	await expect(page.getByRole("heading", { level: 1 })).toContainText("(1)");
	await expect(page.getByLabel("Tell it")).toHaveValue(FULL);
	await page.getByRole("button", { name: "Check it" }).click();
	await expect(page.getByRole("region", { name: "How it went" })).toBeVisible();
	await page.getByRole("button", { name: "Tell it again" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText("(2)");
});

test("a cold question leaves the choice of story to you", async ({
	page,
}, info) => {
	await page.goto("/practice");
	await page.getByRole("link", { name: /Rehearse a story/ }).click();
	await page.getByRole("radio", { name: "Cold question" }).check();
	await page.getByRole("button", { name: "Start" }).click();
	await page
		.getByLabel("Tell it")
		.fill(`${FULL} I designed the original queue.`);
	await expect(page.getByRole("button", { name: "Check it" })).toBeDisabled();
	// The stand-in finds "Saying no to the rewrite" closest to a conflict only.
	await page
		.getByLabel("Which story is this?")
		.selectOption({ label: "Saying no to the rewrite" });
	await page.getByRole("button", { name: "Check it" }).click();
	const result = page.getByRole("region", { name: "How it went" });
	await expect(result).toContainText("You made a claim you took back");
	await expect
		.poll(() => historyOf(info.project.name, "saying-no-to-the-rewrite"))
		.not.toEqual([]);
});

test("a story that is gone says so", async ({ page }) => {
	await page.goto("/rehearse?story=never-written&mode=recall&n=3");
	await expect(page.getByText("is not in your bank any more")).toBeVisible();
	await fits(page);
});

test("a cold question names a story that is closer to it", async ({ page }) => {
	// Which question comes depends on the number, so look for the right one.
	for (let n = 0; n < 40; n++) {
		await page.goto(`/rehearse?mode=cold&n=${n}`);
		const asked = await page.getByRole("heading", { level: 1 }).textContent();
		if (/conflict|disagree/i.test(asked ?? "")) break;
	}
	await page.getByLabel("Tell it").fill(FULL);
	await page
		.getByLabel("Which story is this?")
		.selectOption({ label: "Six weeks to a pilot" });
	await page.getByRole("button", { name: "Check it" }).click();
	await expect(page.getByRole("region", { name: "How it went" })).toContainText(
		"“Saying no to the rewrite” may be closer to this question.",
	);
});
