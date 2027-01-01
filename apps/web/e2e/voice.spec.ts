import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parseSession } from "@slothprep/core/sessions";
import { careerOpsDir, voiceLog } from "./env";

// The speech program is packages/core/test-support/stub-voice.mjs, which hears
// the same sentence whatever it is sent. The browser has a made-up microphone.

test.describe.configure({ mode: "default" });
test.use({
	launchOptions: {
		args: [
			"--use-fake-device-for-media-stream",
			"--use-fake-ui-for-media-stream",
		],
	},
});

const SAID = "Um, I think we moved the traffic in two weeks, and I led it.";
const sessions = (project: string) =>
	join(careerOpsDir(project), "interview-prep/sessions");
const asked = (project: string) =>
	readFileSync(voiceLog(project), "utf8")
		.trim()
		.split("\n")
		.map((l) => JSON.parse(l));

const begin = async (page: Page, round: string) => {
	await page.goto("/mock");
	await page.getByLabel("Round").selectOption(round);
	await page.getByLabel("Out loud").check();
	await page.getByRole("button", { name: "Start the interview" }).click();
};
/** Ends the interview and reads what was saved. */
const end = async (page: Page, project: string) => {
	await page.getByRole("button", { name: "End the interview" }).click();
	// What it is called depends on whether something was said already.
	await page.getByRole("button", { name: /^End (it now|without)/ }).click();
	await expect(page).toHaveURL(/\/history\//);
	const id = page.url().split("/").at(-1) ?? "";
	return parseSession(
		readFileSync(join(sessions(project), `${id}.md`), "utf8"),
	);
};
const question = (page: Page) => page.getByRole("heading", { level: 1 });
// Screen readers are told as well, outside the page itself.
const listening = (page: Page) => page.getByRole("main").getByText("Listening");
const answer = (page: Page) => page.getByLabel("Your answer");

test("an interview is spoken from the first question to the last answer", async ({
	page,
}, info) => {
	await begin(page, "screen");
	await expect(question(page)).toHaveText(
		"Tell me about a problem you took on that was not yours.",
	);
	await expect(listening(page)).toBeVisible();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	const a11y = await new AxeBuilder({ page }).analyze();
	expect(a11y.violations).toEqual([]);

	// Silence ends the answer, and the interviewer goes on by itself.
	await expect(question(page)).toHaveText("What would you do differently now?");
	await expect(page.getByText("Question 1 of 5")).toBeVisible();
	// Spoken to, not only shown.
	expect(asked(info.project.name)).toContainEqual(
		expect.objectContaining({
			op: "speak",
			text: "What would you do differently now?",
		}),
	);
	await expect(question(page)).toHaveText(
		"Tell me about a time you disagreed with your team.",
	);
	const saved = await end(page, info.project.name);
	expect(saved.delivery).toBe("spoken");
	expect(saved.turns[0]?.answer).toBe(SAID);
	// From the first word to the last, as the speech program measured it.
	expect(saved.answer_seconds).toEqual([7, 7]);
});

test("an answer can end with a button, and be corrected before it is sent", async ({
	page,
}, info) => {
	await begin(page, "final");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.getByRole("button", { name: "Stop and check the text" }).click();
	await expect(answer(page)).toHaveValue(SAID);
	await expect(answer(page)).toBeEditable();
	await answer(page).fill(SAID.replace("traffic", "parcels"));
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(question(page)).toHaveText("What would you do differently now?");

	// The choice stays, and the next one is listened to without asking.
	await expect(page.getByLabel("Send when I stop talking")).not.toBeChecked();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.getByRole("button", { name: "I am done" }).click();
	await expect(question(page)).toHaveText(
		"Tell me about a time you disagreed with your team.",
	);
	const saved = await end(page, info.project.name);
	expect(saved.turns.map((t) => t.answer)).toEqual([
		SAID.replace("traffic", "parcels"),
		SAID,
	]);
});

test("a reload keeps what was said and goes on when asked to", async ({
	page,
}) => {
	await begin(page, "onsite");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	// Browsers allow sound only after a click, and the test's own checks count
	// as one.
	await page.addInitScript(() =>
		Object.defineProperty(navigator, "userActivation", {
			value: { hasBeenActive: false },
		}),
	);
	await page.reload();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.getByRole("button", { name: "Use the microphone" }).click();
	await expect(answer(page)).toHaveValue(/^Um, I think.*Um, I think/);
});

test("without a microphone it says why, and the answer can be typed", async ({
	page,
}) => {
	await page.addInitScript(() => {
		navigator.mediaDevices.getUserMedia = async () => {
			throw new DOMException("no", "NotAllowedError");
		};
	});
	await begin(page, "technical");
	await expect(page.getByRole("alert")).toContainText(
		/may not use the microphone.*Allow it.*type your answer/,
	);
	await answer(page).fill("Then I type it.");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(question(page)).toHaveText("What would you do differently now?");
	await expect(
		page.getByRole("button", { name: "Use the microphone" }),
	).toBeVisible();
});

test("a story can be told out loud", async ({ page }) => {
	await page.goto("/rehearse");
	await page.getByRole("button", { name: "Start" }).click();
	await page.getByRole("button", { name: "Use the microphone" }).click();
	await expect(page.getByLabel("Tell it")).toHaveValue(/^Um, I think/);
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(page.getByLabel("Tell it")).toHaveValue(SAID);
	await expect(page.getByText("0:07")).toBeVisible();
	await page.getByRole("button", { name: "Check it" }).click();
	await expect(page.getByRole("region", { name: "How it went" })).toBeVisible();
});

/** Microphone tracks that are open now. */
const open = (page: Page) =>
	page.evaluate(
		() =>
			(window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter(
				(t) => t.readyState === "live",
			).length,
	);
const watchTracks = (page: Page) =>
	page.addInitScript(() => {
		const tracks: MediaStreamTrack[] = [];
		Object.assign(window, { tracks });
		const ask = navigator.mediaDevices.getUserMedia.bind(
			navigator.mediaDevices,
		);
		navigator.mediaDevices.getUserMedia = async (c) => {
			const stream = await ask(c);
			tracks.push(...stream.getTracks());
			return stream;
		};
	});

test("leaving in the middle of an answer and coming back keeps it", async ({
	page,
}) => {
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/I led it\.$|two weeks/);
	await page.getByRole("link", { name: "Stories" }).click();
	await expect(question(page)).toContainText("tories");
	await page.goBack();
	// It listens again at once, and adds to what was there.
	await expect(answer(page)).toHaveValue(/^Um, I think.*Um, I think/);
});

test("the shortcut ends a recording like the button does", async ({
	page,
}, info) => {
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await answer(page).press("ControlOrMeta+Enter");
	await expect(question(page)).toHaveText("What would you do differently now?");
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	const saved = await end(page, info.project.name);
	expect(saved.turns[0]?.answer).toBe(SAID);
});

test("an answer that could not be sent waits, and nothing is added to it", async ({
	page,
}) => {
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.route("**/_serverFn/**", (route) =>
		route.request().postData()?.includes("spoken")
			? route.abort()
			: route.continue(),
	);
	await page.getByRole("button", { name: "I am done" }).click();
	await expect(page.getByRole("alert")).toContainText("not running");
	await expect(answer(page)).toHaveValue(SAID);
	await page.waitForTimeout(800);
	await expect(listening(page)).toHaveCount(0);
	await expect(answer(page)).toHaveValue(SAID);
	await page.unroute("**/_serverFn/**");
	await page.getByRole("button", { name: "Send answer" }).click();
	await expect(question(page)).toHaveText("What would you do differently now?");
});

test("typing after a silent start counts as typed, and can go on that way", async ({
	page,
}, info) => {
	const silent = `${voiceLog(info.project.name)}.silent`;
	writeFileSync(silent, "");
	try {
		await watchTracks(page);
		await begin(page, "screen");
		await expect(listening(page)).toBeVisible();
		await page.getByRole("button", { name: "Type from now on" }).click();
		await expect(answer(page)).toBeEditable();
		await expect.poll(() => open(page)).toBe(0);
		await answer(page).fill("Then I type it.");
		await page.getByRole("button", { name: "Send answer" }).click();
		await expect(question(page)).toHaveText(
			"What would you do differently now?",
		);
		await expect(answer(page)).toBeEditable();
		await expect(listening(page)).toHaveCount(0);
		const saved = await end(page, info.project.name);
		expect(saved.delivery).toBe("typed");
	} finally {
		rmSync(silent, { force: true });
	}
});

test("the microphone closes when one types instead, whatever it is doing", async ({
	page,
}) => {
	await watchTracks(page);
	let wait = true;
	await page.route("**/_serverFn/**", async (route) => {
		if (wait && /"key"/.test(route.request().postData() ?? "")) {
			wait = false;
			await new Promise((r) => setTimeout(r, 1500));
		}
		await route.continue();
	});
	await begin(page, "screen");
	await expect(
		page.getByRole("main").getByText("Getting the microphone ready"),
	).toBeVisible();
	await page.getByRole("button", { name: "Type from now on" }).click();
	await expect(answer(page)).toBeEditable();
	await expect.poll(() => open(page)).toBe(0);
});

test("stopping before it listens, and after, closes the microphone", async ({
	page,
}) => {
	await watchTracks(page);
	await page.goto("/rehearse");
	await page.getByRole("button", { name: "Start" }).click();
	let wait = true;
	await page.route("**/_serverFn/**", async (route) => {
		if (wait && /"key"/.test(route.request().postData() ?? "")) {
			wait = false;
			await new Promise((r) => setTimeout(r, 800));
		}
		await route.continue();
	});
	const use = page.getByRole("button", { name: "Use the microphone" });
	await use.click();
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(use).toBeVisible();
	await page.waitForTimeout(1200);
	await expect(use).toBeVisible();
	expect(await open(page)).toBe(0);

	await use.click();
	await expect(page.getByLabel("Tell it")).toHaveValue(/^Um, I think/);
	expect(await open(page)).toBe(1);
	await page.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(page.getByLabel("Tell it")).toHaveValue(SAID);
	await expect.poll(() => open(page)).toBe(0);
});

test("a microphone that is unplugged is noticed, and what was said stays", async ({
	page,
}) => {
	await watchTracks(page);
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.evaluate(() => {
		const [track] = (window as unknown as { tracks: MediaStreamTrack[] })
			.tracks;
		track?.stop();
		track?.dispatchEvent(new Event("ended"));
	});
	await expect(page.getByRole("alert")).toContainText("disconnected");
	await expect(answer(page)).toHaveValue(SAID);
	await expect(answer(page)).toBeEditable();
});

test("ending while the interviewer speaks does not open the microphone", async ({
	page,
}) => {
	await begin(page, "screen");
	await page.getByRole("button", { name: "End the interview" }).click();
	await expect(answer(page)).toBeEditable();
	await page.waitForTimeout(800);
	await expect(listening(page)).toHaveCount(0);
	await page.getByRole("button", { name: "Keep going" }).click();
	await expect(listening(page)).toBeVisible();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
});
