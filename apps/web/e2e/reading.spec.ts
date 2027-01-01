import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ROUTES = [
	"/",
	"/stories",
	"/stories/the-queue-that-ate-tuesday",
	"/stories/saying-no-to-the-rewrite?edit=true",
	"/companies",
	"/companies/northwind-robotics-senior-platform-engineer",
	"/history",
	"/import",
	"/history/northwind-robotics-senior-platform-engineer-screen-2026-12-14",
	"/notes/study-plan",
	"/practice",
	"/mock",
	"/mock/names",
	"/mock/briefing?company=northwind-robotics-senior-platform-engineer",
	"/rehearse",
	"/rehearse?story=the-queue-that-ate-tuesday&mode=recall&n=3",
	"/drills",
	"/drills/kv-store",
	"/drills/problems",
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

test("Try again recovers from a failed load", async ({ page }) => {
	await page.goto("/companies");
	await page.route("**/_serverFn/**", (r) => r.abort());
	await page.getByRole("link", { name: "History" }).first().click();
	await expect(
		page.getByRole("heading", { name: "This page could not be loaded" }),
	).toBeVisible({ timeout: 15_000 });
	await page.unroute("**/_serverFn/**");
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("History");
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
						// A radio or checkbox is tapped through the label around it.
						.map((e) =>
							e.matches("[type=radio], [type=checkbox]")
								? (e.closest("label") ?? e)
								: e,
						)
						.filter((e) => e.getBoundingClientRect().height < 44)
						.map((e) => e.textContent || e.getAttribute("name")),
				);
			expect(small, "tap targets under 44px").toEqual([]);
		}
		expect(errors).toEqual([]);
	});
}
