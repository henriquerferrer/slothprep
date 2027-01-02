import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { careerOpsDir, stateDir } from "./env";

// Claude is a stand-in. A spoken talk is in voice.spec.ts, because there is
// only one microphone.

test.describe.configure({ mode: "default" });

const DECK = "moving-parcels-without-losing-any";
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
const begin = async (page: Page, during: string, after: string) => {
	await page.goto(`/present/${DECK}`);
	await page
		.getByRole("group", { name: "Questions in the middle of it" })
		.getByLabel(during, { exact: true })
		.check();
	await page
		.getByRole("group", { name: "Questions at the end" })
		.getByLabel(after, { exact: true })
		.check();
	await page.getByRole("button", { name: "Go to the first slide" }).click();
	await expect(page).toHaveURL(/\/talk\?/);
};
const talkOf = (project: string, page: Page) =>
	JSON.parse(
		readFileSync(
			join(stateDir(project), "talks", `${page.url().split("/").at(-1)}.json`),
			"utf8",
		),
	);

test("a typed talk is interrupted, finished and reported on", async ({
	page,
}, info) => {
	await begin(page, "One", "One");
	await page.getByRole("button", { name: "Type instead" }).click();
	const say = page.getByLabel("What you say to this slide");
	const next = page.getByRole("button", { name: "Next slide" });
	await expect(
		page.getByRole("heading", { name: "Moving parcels without losing any" }),
	).toBeVisible();
	await page.getByText("Your notes").click();
	await expect(page.getByText("Say who I am in one sentence.")).toBeVisible();
	await fits(page);
	await say.fill("I am Robin, and this is about parcels that got lost.");
	await next.click();
	// This one is read from the slide.
	await say.fill(
		"Workers lost delivery updates when they restarted. Customers saw parcels that never moved. 0.5% of all updates were gone.",
	);
	// The arrow keys belong to the text while it has the focus.
	await say.press("ArrowRight");
	await expect(page.getByText("Slide 2 of 5")).toBeVisible();
	await next.click();
	await expect(page.getByText("Slide 3 of 5")).toBeVisible();
	await say.fill("There is one list of everything we have seen.");

	await next.click();
	const panel = page.getByRole("heading", { level: 1 });
	await expect(panel).toContainText("On “What I built”");
	await expect(panel).toBeFocused();
	await expect(page.getByText("The panel, on slide 3")).toBeVisible();
	await fits(page);
	await page.getByLabel("Your answer").fill("The list would run full first.");
	// Nothing is lost when the page is loaded again.
	await page.reload();
	await expect(page.getByLabel("Your answer")).toHaveValue(
		"The list would run full first.",
	);
	await page.getByRole("button", { name: "Go on with the talk" }).click();

	await expect(page.getByText("Slide 4 of 5")).toBeVisible();
	await expect(panel).toBeFocused();
	// Still typing, although the page was loaded again.
	await expect(page.getByText("Listening")).toHaveCount(0);
	await say.fill("We saw 12 million messages in the first 3 months.");
	await page.getByRole("button", { name: "Next slide" }).focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByText("This is the last one")).toBeVisible();
	await page.getByRole("button", { name: "Take questions" }).click();
	await expect(panel).toContainText("what would break first? (2)");
	await page.getByRole("button", { name: "Finish" }).click();

	await expect(page).toHaveURL(/\/present\/report\//);
	await expect(page.getByText("Parcels are not lost any more.")).toBeVisible();
	await expect(panel).toHaveText("Not there yet");
	await expect(page.getByText("You read slide 2 out nearly")).toBeVisible();
	await expect(
		page.getByText(
			"Slide 4 shows “14 million messages”. You said “We saw 12 million messages in the first 3 months”.",
		),
	).toBeVisible();
	await expect(page.getByText("You gave no answer.")).toBeVisible();
	// The stub quotes something nobody said.
	await expect(page.getByText("saved the whole company")).toHaveCount(0);
	await expect(page.getByText(/^Comes back on/)).toBeVisible();
	await fits(page);

	const saved = talkOf(info.project.name, page);
	expect(saved.parts.filter((p: { question: string }) => p.question)).toEqual([
		expect.objectContaining({
			slide: 2,
			text: "The list would run full first.",
			seconds: null,
		}),
		expect.objectContaining({ slide: 4, text: "" }),
	]);
	const progress = JSON.parse(
		readFileSync(
			join(careerOpsDir(info.project.name), "interview-prep/progress.json"),
			"utf8",
		),
	);
	expect(progress.items[`talk:${DECK}`].history).toHaveLength(1);

	await page.getByRole("link", { name: "Give it again" }).click();
	await expect(
		page.getByRole("region", { name: "Talks you gave" }).getByRole("listitem"),
	).toHaveCount(1);
});

test("a talk keeps its slides, and two presses do not end it", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/three-slides.md",
	);
	const text =
		"# First\n\n---\n\n# Second\n\n---\n\n# Third\n\n```\n" +
		"a long line of code ".repeat(20) +
		"\n```\n";
	writeFileSync(file, text);
	try {
		await page.goto("/present/three-slides");
		for (const name of [
			"Questions in the middle of it",
			"Questions at the end",
		]) {
			await page.getByRole("group", { name }).getByLabel("None").check();
		}
		await page.getByRole("button", { name: "Go to the first slide" }).click();
		await page.getByRole("button", { name: "Type instead" }).click();
		const slide = page.getByRole("heading", { level: 1 });
		await page.getByLabel("What you say to this slide").fill("Hello, all.");
		// Someone corrects the deck while the talk is open.
		writeFileSync(file, `# New\n\n---\n\n${text}`);
		await page.reload();
		await expect(slide).toHaveText("First");
		await expect(page.getByText("Slide 1 of 3")).toBeVisible();
		await page.getByRole("button", { name: "Next slide" }).click();
		await expect(slide).toHaveText("Second");

		await page.getByRole("button", { name: "Next slide" }).dblclick();
		await expect(slide).toHaveText("Third");
		await page.waitForTimeout(1200);
		await expect(page.getByText("This is the last one")).toBeVisible();
		// The arrows scroll the code while it has the focus.
		await page.locator("main pre").focus();
		await page.keyboard.press("ArrowLeft");
		await expect(slide).toHaveText("Third");
		// A clicker sends these, and they go on working.
		await page.keyboard.press("PageUp");
		await expect(slide).toHaveText("Second");
		await page.keyboard.press("PageDown");
		await expect(slide).toHaveText("Third");
		await page.waitForTimeout(700);
		await page.getByRole("button", { name: "End the talk" }).click();
		await expect(page).toHaveURL(/\/present\/report\//);
		expect(
			talkOf(info.project.name, page).slides.map(
				(s: { title: string }) => s.title,
			),
		).toEqual(["First", "Second", "Third"]);
	} finally {
		rmSync(file, { force: true });
	}
});

test("from the questions there is a way back to the slides", async ({
	page,
}, info) => {
	await begin(page, "None", "One");
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello, all.");
	for (let i = 2; i <= 5; i++) {
		await page.getByRole("button", { name: "Next slide" }).click();
		await expect(page.getByText(`Slide ${i} of 5`)).toBeVisible();
	}
	await page.getByRole("button", { name: "Take questions" }).click();
	await expect(page.getByLabel("Your answer")).toBeVisible();
	await page.getByRole("button", { name: "Back to the slides" }).click();
	await expect(page.getByText("This is the last one")).toBeVisible();
	await page.getByRole("button", { name: "Take questions" }).click();
	// An answer that was begun is kept.
	await page.getByLabel("Your answer").fill("The list would run full.");
	await page.getByRole("button", { name: "Back to the slides" }).click();
	await expect(page.getByText("This is the last one")).toBeVisible();
	await page.getByRole("button", { name: "Take questions" }).click();
	await expect(page).toHaveURL(/\/present\/report\//);
	expect(
		talkOf(info.project.name, page)
			.parts.filter((p: { question: string | null }) => p.question)
			.map((p: { text: string }) => p.text),
	).toEqual(["The list would run full."]);
});

test("there is a way back while the panel thinks, and when it cannot ask", async ({
	page,
}) => {
	await begin(page, "None", "One");
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello, all.");
	for (let i = 2; i <= 5; i++) {
		await page.getByRole("button", { name: "Next slide" }).click();
		await expect(page.getByText(`Slide ${i} of 5`)).toBeVisible();
	}
	let fail = () => {};
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("ended")) return route.continue();
		await new Promise<void>((r) => {
			fail = r;
		});
		await route.abort();
	});
	const back = page.getByRole("button", { name: "Back to the slides" });
	await page.getByRole("button", { name: "Take questions" }).click();
	await expect(page.getByText("The panel is thinking")).toBeVisible();
	await back.click();
	await expect(page.getByText("This is the last one")).toBeVisible();
	fail();
	await expect(
		page.getByRole("button", { name: "Take questions" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Take questions" }).click();
	await expect(page.getByText("The panel is thinking")).toBeVisible();
	await page.waitForTimeout(300);
	fail();
	await expect(page.getByRole("alert")).toBeVisible();
	await back.click();
	await expect(page.getByText("This is the last one")).toBeVisible();
});

test("a deck with pictures inside can be added from a file", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/a-deck-with-pictures.md",
	);
	try {
		await page.goto("/present");
		await page.getByLabel("From a file").setInputFiles({
			name: "deck.md",
			mimeType: "text/markdown",
			buffer: Buffer.from(
				`# A deck with pictures\n\n![p](data:image/png;base64,${"A".repeat(900_000)})\n\n---\n\n## Two\n\n- b\n`,
			),
		});
		await expect(page.getByText("Pictures inside the file")).toBeVisible();
		await page.getByRole("button", { name: "Save the deck" }).click();
		await expect(page.getByText("2 slides")).toBeVisible();
		// One that was put into the folder by hand can be edited as well.
		writeFileSync(
			file,
			`# A deck with pictures\n\n<img src="data:image/png;base64,${"A".repeat(900_000)}">\n\n---\n\n## Two\n`,
		);
		await page.reload();
		await page.getByRole("button", { name: "Edit the text" }).click();
		await page.getByRole("button", { name: "Save the changes" }).click();
		await expect(
			page.getByRole("button", { name: "Edit the text" }),
		).toBeVisible();
	} finally {
		if (existsSync(file)) rmSync(file);
	}
});

test("a deck is added from text, changed, and refused when it has no slides", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/a-week-with-the-queue.md",
	);
	try {
		await page.goto("/present");
		await fits(page);
		const text = page.getByLabel("Slides", { exact: false }).last();
		await text.fill("---\n\n---");
		await page.getByRole("button", { name: "Save the deck" }).click();
		await expect(page.getByRole("alert")).toContainText("There are no slides");
		await text.fill("# A week with the queue\n\n---\n\n## Monday\n\n- Calm\n");
		await page.getByRole("button", { name: "Save the deck" }).click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"A week with the queue",
		);
		await expect(page.getByText("2 slides")).toBeVisible();
		await page.getByRole("button", { name: "Edit the text" }).click();
		await page
			.getByLabel("Slides", { exact: false })
			.last()
			.fill("# A week with the queue\n\n---\n\n## Tuesday\n\n- Not calm\n");
		await page.getByRole("button", { name: "Save the changes" }).click();
		await expect(
			page.locator("summary").filter({ hasText: "Tuesday" }),
		).toBeVisible();
		expect(readFileSync(file, "utf8")).toContain("## Tuesday");
	} finally {
		if (existsSync(file)) rmSync(file);
	}
});

test("a deck changed elsewhere is not replaced before both are seen", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/a-changed-deck.md",
	);
	writeFileSync(file, "# A changed deck\n\n---\n\n## Mine\n");
	try {
		await page.goto("/present/a-changed-deck");
		await page.getByRole("button", { name: "Edit the text" }).click();
		const text = page.getByRole("textbox", { name: "Slides" });
		await text.fill("# A changed deck\n\n---\n\n## My edit\n");
		writeFileSync(file, "# A changed deck\n\n---\n\n## Theirs\n");
		// The page reads the file again when one comes back to it.
		await page.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange")),
		);
		await expect(
			page.getByRole("button", { name: "Save the changes" }),
		).toBeVisible();
		await page.waitForTimeout(500);
		await page.getByRole("button", { name: "Save the changes" }).click();
		await expect(page.getByRole("alert")).toContainText(
			"changed in another program",
		);
		expect(readFileSync(file, "utf8")).toContain("## Theirs");
		await expect(text).toHaveValue(/My edit/);
		await page.getByText("The file as it is now").click();
		await expect(page.getByText("## Theirs")).toBeVisible();
		await fits(page);
		await page.getByRole("button", { name: "Replace it with mine" }).click();
		await expect(
			page.locator("summary").filter({ hasText: "My edit" }),
		).toBeVisible();
		expect(readFileSync(file, "utf8")).toContain("## My edit");
	} finally {
		rmSync(file, { force: true });
	}
});

test("leaving with slides that are not saved asks first", async ({ page }) => {
	const history = page.getByRole("link", { name: "History" }).first();
	const text = page.getByRole("textbox", { name: "Slides" });
	await page.goto("/present");
	await text.fill("# Half a deck");
	await history.click();
	await expect(page.getByText("Your edits are not saved")).toBeVisible();
	await fits(page);
	await page.getByRole("button", { name: "Keep editing" }).click();
	await expect(text).toHaveValue("# Half a deck");
	await expect(text).toBeFocused();

	await text.fill("");
	await page.getByRole("link", { name: /^Moving parcels/ }).click();
	await page.getByRole("button", { name: "Edit the text" }).click();
	await text.fill("# Something else");
	await history.click();
	await page.getByRole("button", { name: "Discard edits" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("History");
});

test("a talk left in the middle is found again, and can end before the last slide", async ({
	page,
	context,
}, info) => {
	await begin(page, "None", "None");
	await page.getByRole("button", { name: "Type instead" }).click();
	const say = page.getByLabel("What you say to this slide");
	await say.fill("Hello, all.");
	await page.getByRole("button", { name: "Next slide" }).click();
	await say.fill("This is the problem.");
	await page.getByRole("link", { name: "Stories" }).first().click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText("tories");

	// Also in another tab, and after the browser was closed.
	const other = await context.newPage();
	await other.goto("/present");
	const open = other.getByRole("region", { name: "Not finished" });
	await expect(open.getByRole("link")).toContainText("at slide 2 of 5");
	await other.close();

	await page.goto(`/present/${DECK}`);
	const unfinished = page.getByRole("region", { name: "Not finished" });
	await expect(unfinished.getByRole("listitem")).toHaveCount(1);
	await fits(page);
	await unfinished.getByRole("link").click();
	await expect(say).toHaveValue("This is the problem.");
	await page.getByRole("button", { name: "End the talk here" }).click();
	await expect(page).toHaveURL(/\/present\/report\//);
	expect(talkOf(info.project.name, page).parts).toHaveLength(2);

	await page.goto("/present");
	await expect(unfinished).toHaveCount(0);
});

test("an unfinished talk can be deleted, and a finished one is not begun again", async ({
	page,
}) => {
	await begin(page, "None", "None");
	const room = page.url();
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello, all.");
	await page.goto("/present");
	const unfinished = page.getByRole("region", { name: "Not finished" });
	await unfinished.getByRole("button", { name: "Delete" }).click();
	await page.waitForTimeout(800);
	await page.getByRole("button", { name: "Delete this talk" }).click();
	await expect(unfinished).toHaveCount(0);

	await page.goto(room);
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello again.");
	await page.getByRole("button", { name: "End the talk here" }).click();
	await expect(page).toHaveURL(/\/present\/report\//);
	await page.goto(room);
	await expect(page).toHaveURL(/\/present\/report\//);
});

test("an answer to the panel is enough to find a talk again", async ({
	page,
}) => {
	await begin(page, "One", "None");
	await page.getByRole("button", { name: "Type instead" }).click();
	for (let i = 2; i <= 3; i++) {
		await page.getByRole("button", { name: "Next slide" }).click();
		await expect(page.getByText(`Slide ${i} of 5`)).toBeVisible();
	}
	await page.getByRole("button", { name: "Next slide" }).click();
	await page.getByLabel("Your answer").fill("The list would run full.");
	await page.goto("/present");
	const unfinished = page.getByRole("region", { name: "Not finished" });
	await unfinished.getByRole("link").click();
	await expect(page.getByLabel("Your answer")).toHaveValue(
		"The list would run full.",
	);
	await page.goto("/present");
	await unfinished.getByRole("button", { name: "Delete" }).click();
	await page.waitForTimeout(800);
	await page.getByRole("button", { name: "Delete this talk" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("a second tab does not take away an answer that is being typed", async ({
	page,
	context,
}) => {
	await begin(page, "None", "One");
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello, all.");
	const other = await context.newPage();
	let late = false;
	await other.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes("ended")) {
			await new Promise((r) => setTimeout(r, 2000));
			late = true;
		}
		await route.continue();
	});
	await other.goto(page.url());
	await expect(other.getByLabel("What you say to this slide")).toHaveValue(
		"Hello, all.",
	);
	await page
		.getByRole("button", { name: "End here and take questions" })
		.click();
	const answer = page.getByLabel("Your answer");
	await answer.fill("My long answer");
	await expect.poll(() => late).toBe(true);
	await page.waitForTimeout(1500);
	await expect(answer).toHaveValue("My long answer");
	await other.close();
});

test("a talk outlives its deck, and a finished one is not listed", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/a-short-life.md",
	);
	writeFileSync(file, "# A short life\n\n---\n\n# The end\n");
	try {
		await page.goto("/present/a-short-life");
		await page
			.getByRole("group", { name: "Questions in the middle of it" })
			.getByLabel("None")
			.check();
		await page
			.getByRole("group", { name: "Questions at the end" })
			.getByLabel("None")
			.check();
		await page.getByRole("button", { name: "Go to the first slide" }).click();
		await page.getByRole("button", { name: "Type instead" }).click();
		await page.getByLabel("What you say to this slide").fill("Hello, all.");
		rmSync(file);
		await page.goto("/present");
		const unfinished = page.getByRole("region", { name: "Not finished" });
		await unfinished.getByRole("link").click();
		await expect(page.getByLabel("What you say to this slide")).toHaveValue(
			"Hello, all.",
		);
		// It arrives, but the page never hears that it did.
		await page.route("**/_serverFn/**", async (route) => {
			if (!route.request().postData()?.includes("Hello, all.")) {
				return route.continue();
			}
			await route.fetch();
			await route.abort();
		});
		await page.getByRole("button", { name: "End the talk here" }).click();
		await expect(page.getByRole("alert")).toBeVisible();
		await page.goto("/present");
		await expect(
			page.getByRole("region", { name: "Your decks" }),
		).toBeVisible();
		await expect(unfinished).toHaveCount(0);
	} finally {
		rmSync(file, { force: true });
	}
});

test("saving while the page asks about unsaved edits stays on the deck", async ({
	page,
}, info) => {
	const file = join(
		careerOpsDir(info.project.name),
		"interview-prep/presentations/back-and-save.md",
	);
	writeFileSync(file, "# Back and save\n");
	try {
		await page.goto("/present");
		await page.getByRole("link", { name: /^Back and save/ }).click();
		await page.getByRole("button", { name: "Edit the text" }).click();
		await page
			.getByRole("textbox", { name: "Slides" })
			.fill("# Back and save\n\n---\n\n# Two");
		await page.goBack();
		await expect(page.getByText("Your edits are not saved")).toBeVisible();
		await page.getByRole("button", { name: "Save the changes" }).click();
		await expect(page.getByText("2 slides")).toBeVisible();
		await expect(page).toHaveURL(/\/present\/back-and-save$/);
	} finally {
		rmSync(file, { force: true });
	}
});
