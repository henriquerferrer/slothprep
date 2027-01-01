import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { careerOpsDir } from "./env";

const ROUTES = [
	"/",
	"/stories",
	"/stories/the-queue-that-ate-tuesday",
	"/stories/saying-no-to-the-rewrite?edit=true",
	"/companies",
	"/companies/northwind-robotics-senior-platform-engineer",
	"/history",
	"/history/northwind-robotics-senior-platform-engineer-screen-2026-12-14",
	"/notes/study-plan",
];

test("Today leads with the next interview and the missing stories", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Northwind Robotics, technical phone screen",
	);
	await expect(page.getByText("4 March 2099, 15:00")).toBeVisible();
	await expect(
		page.getByRole("link", { name: /Halcyon Health, system design/ }),
	).toContainText("No prep file");
	await expect(page.getByText(/No story covers .*failure/)).toBeVisible();

	await page
		.getByRole("link", { name: "Open Northwind Robotics prep" })
		.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Northwind Robotics",
	);
});

test("Stories shows coverage, gaps and entries that do not count", async ({
	page,
}) => {
	await page.goto("/stories");
	const conflict = page.getByRole("row", { name: /^Conflict/ });
	await expect(conflict.getByText("Covered")).toHaveCount(1);
	await expect(page.getByRole("row", { name: /^Failure/ })).toContainText(
		"No story yet",
	);
	await expect(
		page.getByText(/The migration I rolled back twice.*no Action line/),
	).toBeVisible();
});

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

test("a company page joins rounds, sources, report and sessions", async ({
	page,
}) => {
	await page.goto("/companies");
	await page.getByRole("link", { name: /Northwind Robotics/ }).click();
	await expect(
		page.getByRole("heading", { name: "2. Technical phone screen" }),
	).toBeVisible();
	await expect(page.getByText("Glassdoor (2026-08)")).toBeVisible();
	await expect(page.getByText("inferred from JD")).toBeVisible();
	await page.getByRole("link", { name: "The queue that ate Tuesday" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"The queue that ate Tuesday",
	);
	await page.goBack();
	await page.getByRole("link", { name: "screen, 14 December 2026" }).click();
	await expect(
		page.getByRole("heading", { name: "Why Northwind?" }),
	).toBeVisible();
});

test("a request from another site is refused", async ({ request }) => {
	const res = await request.get("/", {
		headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" },
	});
	expect(res.status()).toBe(403);
	const post = await request.post("/", {
		headers: { origin: "https://evil.example" },
	});
	expect(post.status()).toBe(403);
});

for (const route of ROUTES) {
	test(`${route} is accessible and fits the screen`, async ({ page }, info) => {
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto(route);
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(
			violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`),
		).toEqual([]);

		const wide = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth,
		);
		expect(wide, "the page scrolls sideways").toBe(false);

		if (info.project.name === "mobile") {
			const small = await page
				.locator("a, button, input, textarea, select, summary")
				.evaluateAll((els) =>
					els
						.filter(
							(e) => e.checkVisibility() && !e.closest("p, .sr-only, .prose"),
						)
						.filter((e) => e.getBoundingClientRect().height < 44)
						.map((e) => e.textContent || e.getAttribute("name")),
				);
			expect(small, "tap targets under 44px").toEqual([]);
		}
		expect(errors).toEqual([]);
	});
}
