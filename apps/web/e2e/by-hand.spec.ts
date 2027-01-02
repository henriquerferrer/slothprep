import {
	chmodSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { request as http } from "node:http";
import { dirname, join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { careerOpsDir, PROJECTS } from "./env";

// Files as people leave them. This project has its own server and its own copy
// of the fixture, and its tests change shared files, so they run in order.
test.describe.configure({ mode: "default" });

const at = (path: string) => join(careerOpsDir("by-hand"), path);
const interviews = (...rows: string[]) =>
	writeFileSync(
		at("data/active-interviews.md"),
		[
			"| Company | Role | Round | Date/Time | Status | Notes |",
			"|---|---|---|---|---|---|",
			...rows,
			"",
		].join("\n"),
	);
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const progressFile = (project: string) =>
	join(careerOpsDir(project), "interview-prep/progress.json");
const items = (project: string) =>
	JSON.parse(readFileSync(progressFile(project), "utf8")).items;
const LATIN1 = Buffer.from([0x63, 0x61, 0x66, 0xe9]);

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

test("the weakest point of a design is practised with a design", async ({
	page,
}, info) => {
	const file = progressFile(info.project.name);
	const good = readFileSync(file, "utf8");
	const progress = JSON.parse(good);
	const [some] = Object.values<{ kind: string }>(progress.items);
	progress.items["question:depth"] = {
		...some,
		key: "question:depth",
		kind: "question",
		title: "How does the queue keep its order?",
	};
	writeFileSync(file, JSON.stringify(progress));
	try {
		await page.goto("/");
		const link = page.getByRole("link", { name: /How does the queue keep/ });
		await expect(link).toContainText("system design");
		await link.click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"System design",
		);
		// It is there while choosing and while designing.
		const question = page.getByText("How does the queue keep its order?");
		await expect(question).toBeVisible();
		await page.getByRole("button", { name: "Start the design" }).click();
		await expect(page).toHaveURL(/\/design\/[0-9a-f-]{36}$/);
		await expect(question).toBeVisible();
	} finally {
		writeFileSync(file, good);
	}
});

test("an interview without a readable date is still listed", async ({
	page,
}) => {
	interviews(
		"| Halcyon Health | Staff Engineer | HR screen | Thursday at 15:00 | scheduled | bring id \\| laptop. |",
		"| Called Off Ltd | Engineer | Final | 2099-01-01 | cancelled | |",
		"| Long Gone Ltd | Engineer | Final | 2020-01-01 | scheduled | |",
	);
	await page.goto("/");
	await expect(title(page)).toHaveText("Halcyon Health, HR screen");
	await expect(page.getByText("Thursday at 15:00")).toBeVisible();
	await expect(
		page.getByText("bring id | laptop.", { exact: false }),
	).toBeVisible();
	await expect(page.getByText("laptop..")).toHaveCount(0);
	await expect(page.getByText("No prep file")).toBeVisible();
	await expect(page.getByText("Called Off Ltd")).toHaveCount(0);
	await expect(page.getByText("Long Gone Ltd")).toHaveCount(0);

	await page
		.getByRole("link", { name: "Open Halcyon Health", exact: true })
		.click();
	await expect(page.getByText("HR screen")).toBeVisible();
	await expect(page.getByText("Thursday at 15:00")).toBeVisible();
});

test("a session written as plain text shows its text", async ({ page }) => {
	writeFileSync(
		at("interview-prep/sessions/practice-notes.md"),
		"---\ncompany: practice\nround: screen\ndate: 2026-12-20\n---\n\nIt went well, except for the salary question.\n",
	);
	await page.goto("/history/practice-notes");
	await expect(page.getByText(/except for the salary question/)).toBeVisible();
});

test("a prep file keeps its code, its opening text and its report", async ({
	page,
}) => {
	const file = at(
		"interview-prep/northwind-robotics-senior-platform-engineer.md",
	);
	const text = readFileSync(file, "utf8");
	writeFileSync(
		file,
		`${text.replace(/\n## /, "\nRead the queue story first.\n\n## ")}\n## Warm up\n\n\`\`\`py\nfor robot in fleet: robot.stop()\n\`\`\`\n`,
	);
	await page.goto("/companies/northwind-robotics-senior-platform-engineer");
	await page.getByText("Before the first heading", { exact: true }).click();
	await expect(page.getByText("Read the queue story first.")).toBeVisible();
	await page.getByText("Warm up").click();
	await expect(page.getByText("for robot in fleet")).toBeVisible();
	await expect(page.getByText(/^Report: /).first()).toBeVisible();
});

test("code, quotes and links in a note work in both colour schemes", async ({
	page,
}) => {
	writeFileSync(
		at("interview-prep/loops.md"),
		"# Loops\n\n> Say the invariant first.\n\n```py\nwhile lo < hi: mid = (lo + hi) // 2  # a line that is long enough to need scrolling sideways on any phone\n```\n\n[Stories](story-bank.md), [plan](study-plan.md), [CV](../cv.md), [site](https://example.com), [bank](question-bank.md), [odd](caf%E9.md), [rules](sessions/README.md)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n",
	);
	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme });
		await page.goto("/notes/loops");
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(
			violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`),
			colorScheme,
		).toEqual([]);
	}
	await expect(page.getByRole("link", { name: "CV" })).toHaveCount(0);
	await expect(page.getByRole("link", { name: "bank" })).toHaveCount(0);
	await expect(page.getByRole("link", { name: "rules" })).toHaveCount(0);
	await expect(page.getByRole("link", { name: "site" })).toHaveAttribute(
		"target",
		"_blank",
	);
	await page.getByRole("link", { name: "plan" }).click();
	await expect(title(page)).toHaveText("Study plan");
	await page.goBack();
	await page.locator("main").getByRole("link", { name: "Stories" }).click();
	await expect(title(page)).toHaveText("Stories");
});

test("a large story bank fits a small phone", async ({ page }) => {
	const bank = at("interview-prep/story-bank.md");
	const before = readFileSync(bank, "utf8");
	writeFileSync(
		bank,
		before.replace(
			"## Notes",
			`${Array.from(
				{ length: 6 },
				(_, i) =>
					`### [Other] A story with a fairly long title, number ${i}\n**A (Action):** I did it.\n**Best for questions about:** conflict\n`,
			).join("\n")}\n## Notes`,
		),
	);
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto("/stories");
	const wide = () =>
		page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
	expect(await wide()).toBeLessThanOrEqual(0);
	const region = page.getByRole("region", { name: "Coverage" });
	await region.evaluate((e) => e.scrollTo({ left: 500 }));
	const name = page.getByRole("rowheader", { name: "Conflict" });
	const box = await name.boundingBox();
	expect(box?.x).toBeGreaterThanOrEqual(0);
	writeFileSync(bank, before);
});

for (const route of [
	"/",
	"/stories/the-queue-that-ate-tuesday",
	"/stories/the-queue-that-ate-tuesday?edit=true",
	"/companies",
	"/companies/northwind-robotics-senior-platform-engineer",
	"/history",
	"/notes/loops",
]) {
	test(`${route} fits 320 pixels with long words`, async ({ page }) => {
		interviews(
			`| Halcyon Health | Staff Engineer | Onsite | 2099-03-04 9:30 | scheduled | see /a/very/long/path/${"withoutabreak".repeat(8)} |`,
		);
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto(route);
		await expect(title(page)).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});
}

test("the tabs never cover the control that has focus", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 640 });
	await page.goto("/stories/the-queue-that-ate-tuesday?edit=true");
	const top = (await page.getByRole("navigation").last().boundingBox())?.y ?? 0;
	expect(top).toBeGreaterThan(0);
	await page.getByLabel("Situation").focus();
	for (let i = 0; i < 11; i++) {
		await page.keyboard.press("Tab");
		const focused = page.locator(":focus");
		const name = await focused.evaluate((e) => e.outerHTML.slice(0, 60));
		await expect
			.poll(async () => {
				const box = await focused.boundingBox();
				// Of a tall text box, browsers bring the line with the cursor into view.
				return (box?.y ?? 0) + Math.min(box?.height ?? 0, 44);
			}, name)
			.toBeLessThanOrEqual(top);
	}
});

test("each page has its own title, and focus follows the page", async ({
	page,
}) => {
	await page.goto("/");
	const titles = new Set<string>();
	for (const name of ["Stories", "Companies", "History", "Today"]) {
		await page
			.getByRole("navigation")
			.first()
			.getByRole("link", { name })
			.click();
		await expect(title(page)).toBeFocused();
		await expect(page).toHaveTitle(new RegExp(name));
		titles.add(await page.title());
	}
	expect(titles.size).toBe(4);
	await page.goto("/stories/the-queue-that-ate-tuesday");
	await expect(page).toHaveTitle(/The queue that ate Tuesday/);

	await page.getByRole("link", { name: "Edit story" }).click();
	await page.getByLabel("Result").fill("Half a thought");
	await page.getByRole("link", { name: "History" }).first().click();
	await page.getByRole("button", { name: "Keep editing" }).click();
	await expect(page.getByLabel("Result")).toBeFocused();
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByRole("status")).toHaveText("Story saved");
	await expect(title(page)).toBeFocused();
});

test("a save over another change shows what would be replaced", async ({
	page,
}) => {
	const bank = at("interview-prep/story-bank.md");
	await page.goto("/stories/saying-no-to-the-rewrite?edit=true");
	await page.getByLabel("Reflection").fill("Mine.");
	writeFileSync(
		bank,
		readFileSync(bank, "utf8").replace(
			"I should have framed it as an experiment",
			"Written in another tab: an experiment",
		),
	);
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByText(/Written in another tab/)).toBeVisible();
	await page.getByRole("button", { name: "Save my changes anyway" }).click();
	await expect(page.getByRole("link", { name: "Edit story" })).toBeVisible();
	expect(readFileSync(bank, "utf8")).toContain("**Reflection:** Mine.");
});

test("saving anyway never replaces a change that was not shown", async ({
	page,
}) => {
	const bank = at("interview-prep/story-bank.md");
	await page.goto("/stories/six-weeks-to-a-pilot?edit=true");
	await page.getByLabel("Reflection").fill("Mine.");
	writeFileSync(
		bank,
		readFileSync(bank, "utf8")
			.replace("Real users on week one saved", "THEIR REFLECTION saved")
			.replace("The pilot started on the agreed day", "THEIR RESULT started"),
	);
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByText(/THEIR REFLECTION/)).toBeVisible();
	await expect(page.getByText(/THEIR RESULT/)).toBeHidden();
	await page.getByLabel("Result").fill("My result.");
	await page.getByRole("button", { name: "Save my changes anyway" }).click();
	await expect(page.getByText(/THEIR RESULT/)).toBeVisible();
	expect(readFileSync(bank, "utf8")).toContain("THEIR RESULT");
	await page.getByRole("button", { name: "Save my changes anyway" }).click();
	await expect(page.getByRole("link", { name: "Edit story" })).toBeVisible();
	expect(readFileSync(bank, "utf8")).toContain("My result.");

	// The next save is announced too.
	await expect(page.getByRole("status")).toHaveText("");
	await page.getByRole("link", { name: "Edit story" }).click();
	await page.getByLabel("Result").fill("My second result.");
	await page.getByRole("button", { name: "Save story" }).click();
	await expect(page.getByRole("status")).toHaveText("Story saved");
});

test("a failed load says what to do", async ({ page }) => {
	await page.goto("/companies");
	await page.route("**/_serverFn/**", (r) => r.abort());
	await page.getByRole("link", { name: "History" }).first().click();
	await expect(page.getByRole("alert")).toHaveText(
		"slothprep is not running. Start it again, then try again.",
		{ timeout: 15_000 },
	);
});

test("a closed application does not look like a live one", async ({ page }) => {
	const tracker = at("data/applications.md");
	writeFileSync(
		tracker,
		readFileSync(tracker, "utf8").replace(
			/(\| Northwind Robotics \|.*?\|)( ?)(Interview|Applied)( ?\|)/,
			"$1$2Rejected$4",
		),
	);
	await page.goto("/companies/northwind-robotics-senior-platform-engineer");
	await expect(page.getByText("Rejected", { exact: true })).not.toHaveClass(
		/bg-lichen/,
	);
});

test("a phone may connect only under a name that was allowed", async () => {
	const status = (host: string) =>
		new Promise((resolve, reject) => {
			http(
				{
					host: "127.0.0.1",
					port: PROJECTS["by-hand"].port,
					path: "/",
					headers: { host },
				},
				(res) => {
					res.resume();
					resolve(res.statusCode);
				},
			)
				.on("error", reject)
				.end();
		});
	expect(await status("phone.test")).toBe(200);
	expect(await status("other.test")).toBe(403);
});

test("unreadable files are listed and the rest still works", async ({
	page,
}) => {
	writeFileSync(at("interview-prep/story-bank.md"), LATIN1);
	writeFileSync(at("interview-prep/sessions/broken.md"), LATIN1);
	rmSync(at("data/active-interviews.md"));
	writeFileSync(at("data/active-interviews.md"), LATIN1);
	await page.goto("/");
	await expect(title(page)).toHaveText("No interview is booked");
	for (const name of ["story-bank", "sessions/broken", "active-interviews"]) {
		await expect(
			page.getByRole("listitem").filter({ hasText: name }),
		).toContainText("not UTF-8");
	}
	await page.goto("/companies/northwind-robotics-senior-platform-engineer");
	await expect(title(page)).toHaveText("Northwind Robotics");
	await page.goto("/history");
	await expect(page.getByText("sessions/broken.md")).toBeVisible();
});

test("a damaged progress file is reported and left alone", async ({ page }) => {
	const file = at("interview-prep/progress.json");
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

test("a drill that is due with an assistant starts with one", async ({
	page,
}, info) => {
	const file = progressFile(info.project.name);
	const good = readFileSync(file, "utf8");
	const progress = JSON.parse(good);
	const [some] = Object.values<{ kind: string }>(progress.items);
	progress.items["assisted:rate-limiter"] = {
		...some,
		kind: "assisted",
		title: "Rate limiter, again",
	};
	progress.items["assisted:kv-store"] = {
		...progress.items["assisted:rate-limiter"],
		title: "Key-value store",
	};
	writeFileSync(file, JSON.stringify(progress));
	try {
		await page.goto("/");
		await expect(
			page.getByRole("link", { name: /Rate limiter, again/ }),
		).toHaveAttribute("href", "/drills/rate-limiter?with=assistant");
		// The list of drills knows it too, unless it is due alone as well.
		await page.goto("/drills");
		await expect(
			page.getByRole("link", { name: /^Key-value store/ }),
		).toHaveAttribute("href", "/drills/kv-store?with=assistant");
		// Nothing is open on this one, which only tests in this file use.
		await page.goto("/drills/cache?with=assistant");
		await expect(
			page.getByText("You came to do this one with an assistant."),
		).toBeVisible();
		// The main button is the last one.
		await expect(
			page.getByRole("button", { name: /^Start/ }).last(),
		).toHaveText("Start with an assistant");
	} finally {
		writeFileSync(file, good);
	}
});

test("a talk that could not be scheduled is scheduled later", async ({
	page,
}, info) => {
	const file = progressFile(info.project.name);
	const good = readFileSync(file, "utf8");
	await page.goto("/present/moving-parcels-without-losing-any");
	for (const name of [
		"Questions in the middle of it",
		"Questions at the end",
	]) {
		await page.getByRole("group", { name }).getByLabel("None").check();
	}
	await page.getByRole("button", { name: "Go to the first slide" }).click();
	await page.getByRole("button", { name: "Type instead" }).click();
	await page.getByLabel("What you say to this slide").fill("Hello, all.");
	writeFileSync(file, "{ broken");
	try {
		await page.getByRole("button", { name: "End the talk here" }).click();
		await expect(
			page.getByText("Parcels are not lost any more."),
		).toBeVisible();
		await expect(page.getByRole("alert")).toContainText(
			"progress.json is damaged",
		);
	} finally {
		writeFileSync(file, good);
	}
	await page.reload();
	await expect(page.getByText(/^Comes back on/)).toBeVisible();
	await expect(page.getByRole("alert")).toHaveCount(0);
	expect(
		items(info.project.name)["talk:moving-parcels-without-losing-any"].history,
	).toHaveLength(1);
});

test("a file that cannot be read does not hide what is due", async ({
	page,
}) => {
	const file = at("interview-prep/retracted-claims.md");
	const good = readFileSync(file);
	writeFileSync(file, LATIN1);
	try {
		await page.goto("/");
		await expect(
			page.getByRole("region", { name: "Are you ready?" }),
		).toBeVisible();
	} finally {
		writeFileSync(file, good);
	}
});
