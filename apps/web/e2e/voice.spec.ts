import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { parseSession } from "@slothprep/core/sessions";
import { careerOpsDir, stateDir, voiceLog } from "./env";

// Every test that uses the microphone is in this file, because there is only one
// and these run one after the other.
// The speech program is packages/core/test-support/stub-voice.mjs, which hears
// the same sentence whatever it is sent. The browser has a made-up microphone.

test.describe.configure({ mode: "default" });
test.use({
	launchOptions: {
		args: [
			"--use-fake-device-for-media-stream",
			"--use-fake-ui-for-media-stream",
			// Played nowhere, so the speakers of this computer do not matter.
			"--disable-audio-output",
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

test("the microphone closes while the text is checked", async ({ page }) => {
	await watchTracks(page);
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.getByRole("button", { name: "Stop and check the text" }).click();
	await expect(answer(page)).toBeEditable();
	await expect.poll(() => open(page)).toBe(0);
	// And while someone decides whether to end.
	await page.getByRole("button", { name: "Use the microphone" }).click();
	await expect(listening(page)).toBeVisible();
	await page.getByRole("button", { name: "End the interview" }).click();
	await expect.poll(() => open(page)).toBe(0);
});

test("time runs for someone who never pauses, and the shortcut stops it", async ({
	page,
}, info) => {
	const fluent = `${voiceLog(info.project.name)}.fluent`;
	writeFileSync(fluent, "");
	try {
		await page.goto("/rehearse");
		await page
			.getByRole("button", { name: /^(Tell it|Start)/ })
			.first()
			.click();
		await page.getByRole("button", { name: "Use the microphone" }).click();
		await expect(listening(page)).toBeVisible();
		await expect(page.getByText("How long it took")).toBeVisible();
		await expect(page.getByText(/^0:0[2-9]/)).toBeVisible();
		await expect(page.getByLabel("Tell it")).toHaveValue("");
		await page.getByLabel("Tell it").press("ControlOrMeta+Enter");
		await expect(page.getByLabel("Tell it")).toHaveValue(SAID);
	} finally {
		rmSync(fluent, { force: true });
	}
});

test("a browser that plays no sound is not passed over in silence", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const state = Object.getOwnPropertyDescriptor(
			BaseAudioContext.prototype,
			"state",
		);
		Object.defineProperty(AudioContext.prototype, "state", {
			get() {
				// Only the one that plays.
				return this.sampleRate === 24000 ? "suspended" : state?.get?.call(this);
			},
		});
	});
	await begin(page, "screen");
	await expect(page.getByRole("alert")).toContainText("played no sound");
	await expect(question(page)).toContainText("Tell me about a problem");
	await expect(listening(page)).toBeVisible();
});

test("the space bar ends the first answer too", async ({ page }) => {
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await page.goto("/mock");
	await page.getByLabel("Round").selectOption("screen");
	await page.getByLabel("Out loud").check();
	await page.getByRole("button", { name: "Start the interview" }).click();
	await expect(listening(page)).toBeVisible();
	await expect(page.getByRole("button", { name: "I am done" })).toBeFocused();
});

test("a second tab takes the microphone, and the first says so", async ({
	page,
	context,
}) => {
	await begin(page, "screen");
	await page.getByLabel("Send when I stop talking").uncheck();
	await expect(listening(page)).toBeVisible();
	const second = await context.newPage();
	await begin(second, "screen");
	await expect(listening(second)).toBeVisible();
	await expect(page.getByRole("alert")).toContainText("Another tab");
	await expect(answer(page)).toBeEditable();
});

test("an answer nobody heard is not sent, and the microphone closes", async ({
	page,
}, info) => {
	const silent = `${voiceLog(info.project.name)}.silent`;
	writeFileSync(silent, "");
	try {
		await watchTracks(page);
		await begin(page, "screen");
		await expect(listening(page)).toBeVisible();
		await page.getByRole("button", { name: "I am done" }).click();
		await expect(page.getByRole("alert")).toContainText("Nothing was heard");
		await expect(answer(page)).toBeFocused();
		await expect.poll(() => open(page)).toBe(0);
		rmSync(silent);
		await page.getByRole("button", { name: "Use the microphone" }).click();
		await expect(listening(page)).toBeVisible();
		await expect(page.getByRole("alert")).toHaveCount(0);
	} finally {
		rmSync(silent, { force: true });
	}
});

test("the microphone does not wait for ever for the next question", async ({
	page,
}) => {
	await page.clock.install();
	await watchTracks(page);
	await begin(page, "screen");
	await expect(listening(page)).toBeVisible();
	await page.route("**/_serverFn/**", async (route) => {
		// The answer arrives, and the next question never comes.
		if (/"turn"/.test(route.request().postData() ?? "")) {
			await new Promise(() => {});
		}
		await route.continue();
	});
	await expect(answer(page)).toHaveValue(/^Um, I think/);
	await expect(listening(page)).toHaveCount(0, { timeout: 15_000 });
	expect(await open(page)).toBe(1);
	await page.clock.fastForward("03:10");
	await expect.poll(() => open(page)).toBe(0);
});

test("sound that is stuck does not stop the interview", async ({ page }) => {
	await page.addInitScript(() => {
		// It says it is running, but its clock stands still.
		const time = Object.getOwnPropertyDescriptor(
			BaseAudioContext.prototype,
			"currentTime",
		);
		Object.defineProperty(AudioContext.prototype, "currentTime", {
			get() {
				return this.sampleRate === 24000 ? 0 : time?.get?.call(this);
			},
		});
	});
	await begin(page, "screen");
	await expect(page.getByRole("alert")).toContainText("played no sound");
	await expect(listening(page)).toBeVisible();
});

test("sound that gets stuck in the middle is given up", async ({ page }) => {
	await page.addInitScript(() => {
		const time = Object.getOwnPropertyDescriptor(
			BaseAudioContext.prototype,
			"currentTime",
		);
		Object.defineProperty(AudioContext.prototype, "currentTime", {
			get() {
				const now = time?.get?.call(this);
				return this.sampleRate === 24000 ? Math.min(now, 0.1) : now;
			},
		});
		// What was started never comes to its end.
		AudioBufferSourceNode.prototype.start = () => {};
		AudioBufferSourceNode.prototype.stop = () => {};
	});
	await begin(page, "screen");
	await expect(page.getByRole("alert")).toContainText("played no sound");
	await expect(listening(page)).toBeVisible();
});

test("a microphone that sends nothing is not listened to for ever", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const add = AudioWorklet.prototype.addModule;
		AudioWorklet.prototype.addModule = function () {
			const silent = `registerProcessor("microphone", class extends AudioWorkletProcessor { process() { return true; } });`;
			return add.call(
				this,
				URL.createObjectURL(new Blob([silent], { type: "text/javascript" })),
			);
		};
	});
	await begin(page, "screen");
	await expect(page.getByRole("alert")).toContainText(
		"No sound comes from the microphone",
		{ timeout: 15_000 },
	);
	await expect(answer(page)).toBeEditable();
});

test("a spoken talk knows what was said to which slide", async ({
	page,
}, info) => {
	await page.goto("/present/moving-parcels-without-losing-any");
	const choose = (group: string, count: string) =>
		page
			.getByRole("group", { name: group })
			.getByLabel(count, { exact: true })
			.check();
	await choose("Questions in the middle of it", "One");
	await choose("Questions at the end", "None");
	await page.getByRole("button", { name: "Go to the first slide" }).click();
	await page.getByRole("button", { name: "Start talking" }).click();
	await expect(listening(page)).toBeVisible();
	await page.waitForTimeout(2500);
	for (const title of ["The problem", "What I built"]) {
		await page.keyboard.press("PageDown");
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
	}
	await page.keyboard.press("PageDown");
	// The microphone stops for the question and then takes the answer.
	await expect(page.getByRole("heading", { level: 1 })).toContainText(
		"On “What I built”",
	);
	await expect(page.getByLabel("Your answer")).toHaveValue(/I led it\.$/);
	await page.getByRole("button", { name: "Go on with the talk" }).click();
	await expect(listening(page)).toBeVisible();
	await page.waitForTimeout(1500);
	await page.keyboard.press("PageDown");
	await page.getByRole("button", { name: "End the talk" }).click();

	await expect(page).toHaveURL(/\/present\/report\//);
	await expect(page.getByText("words a minute")).toBeVisible();
	const id = page.url().split("/").at(-1);
	const { parts } = JSON.parse(
		readFileSync(
			join(stateDir(info.project.name), "talks", `${id}.json`),
			"utf8",
		),
	);
	const talk = parts.filter((p: { question: string }) => !p.question);
	expect(talk[0]).toMatchObject({ slide: 0 });
	expect(talk[0].text).toMatch(/^Um, I think/);
	expect(talk[0].seconds).toBeGreaterThan(1.5);
	expect(new Set(talk.map((p: { slide: number }) => p.slide))).toEqual(
		new Set([0, 1, 2, 3, 4]),
	);
	expect(
		parts.find((p: { question: string }) => p.question).seconds,
	).toBeGreaterThan(0);
});

test("leaving in the middle of a spoken talk keeps what was said", async ({
	page,
}) => {
	await page.goto("/present/moving-parcels-without-losing-any");
	for (const name of [
		"Questions in the middle of it",
		"Questions at the end",
	]) {
		await page.getByRole("group", { name }).getByLabel("None").check();
	}
	await page.getByRole("button", { name: "Go to the first slide" }).click();
	await page.getByRole("button", { name: "Start talking" }).click();
	await expect(listening(page)).toBeVisible();
	// Long enough for the first words and too short for the last ones.
	await page.waitForTimeout(500);
	await page.getByRole("link", { name: "Stories" }).first().click();
	await expect(question(page)).toContainText("tories");
	await page.goto("/present");
	await page
		.getByRole("region", { name: "Not finished" })
		.getByRole("link")
		.click();
	await page.getByRole("button", { name: "End the talk here" }).click();
	await expect(page).toHaveURL(/\/present\/report\//);
	await page.locator("summary").filter({ hasText: "Moving parcels" }).click();
	// The rest only comes once the microphone is asked to stop.
	await expect(page.getByText(/and I led it\.$/).first()).toBeVisible();
});
