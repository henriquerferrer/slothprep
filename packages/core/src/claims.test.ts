import { describe, expect, it } from "vitest";
import { claimedIn, makesClaim, parseRetracted } from "./claims";

describe("claims not to make", () => {
	it("reads the quoted claim of each entry and leaves out the reason", () => {
		expect(
			parseRetracted(
				'# Retracted claims\n\n**"I designed the original queue"** (Lumen Parcel). Reason: I joined after it shipped; say "I found the loss".\n\n- "Led a team of twelve": it was four\n- **Won the 2024 award**\n- grew revenue by 30%\n\n<!-- - "hidden" -->\n',
			),
		).toEqual([
			"I designed the original queue",
			"Led a team of twelve",
			"Won the 2024 award",
			"grew revenue by 30%",
		]);
	});

	it.each([
		"- Cut hosting costs by 40% — finance measured 12%",
		"- Cut hosting costs by 40% - finance measured 12%",
		"- Cut hosting costs by 40% (finance measured 12%)",
		"- Cut hosting costs by 40%. Finance measured 12%.",
		"- Cut hosting costs by 40%. Reason: finance measured 12%",
		"- Cut hosting costs by 40%, because finance measured 12%",
		"- Cut hosting costs by 40% since finance measured 12%",
		"- Cut hosting costs by 40%: finance measured 12%",
		"- Cut hosting costs by 40%, since finance measured 12%",
		"- Cut hosting costs by 40%; finance measured 12%",
		"- Cut hosting costs by 40%, finance measured 12%",
		"- Cut hosting costs by 40%, actually 12% (finance)",
		"- Cut hosting costs by 40% (finance measured 12%).",
		"- Cut hosting costs by 40%—finance measured 12%",
		"- Cut hosting costs by 40%. **Reason:** finance measured 12%",
		"- Cut hosting costs by 40%. 12% according to finance",
		"- Cut hosting costs by 40% → finance measured 12%",
		"- Cut hosting costs by 40% [finance measured 12%]",
	])("leaves out a reason on the same line: %s", (line) => {
		const [claim = ""] = parseRetracted(line);
		expect(makesClaim("You cut hosting costs by 40%.", claim)).toBe(true);
		expect(claim).not.toMatch(/finance/i);
	});

	it.each([
		"Led the platform team since 2019",
		"Led the platform team since March 2019",
		"Was promoted to staff (2019)",
		"Led the U.S. Payments migration",
		"Worked with Dr. Smith on the trial",
		"Reduced latency from 200 – 300 ms to 20 ms",
		"Reduced latency from 200-300 ms to 20 ms",
		"Built the on-call rota, the runbooks and the alerts",
		"Lumen Parcel: designed the original queue",
		"Lumen Parcel — designed the original queue",
		"In March 2021, I led the migration to Kubernetes",
		"In Q3 2021, cut hosting costs",
		"Took the error rate from 5% → 0.1%",
		"Cut p99 from 500 ms → 200 ms",
		"Was promoted to staff (May 2019)",
		"Led the platform team since I joined",
		"Led the team since summer 2019",
	])("does not take part of a claim for a reason: %s", (claim) => {
		expect(parseRetracted(`- ${claim}`)).toEqual([claim]);
	});

	it("leaves out the words that forbid it", () => {
		expect(
			parseRetracted(
				"- Never say: I led the team of four\n- Do not claim that I won the award\n",
			),
		).toEqual(["I led the team of four", "I won the award"]);
	});

	it("ends a claim after a unit, and finds because after a comma", () => {
		expect(
			parseRetracted(
				"- Cut p99 from 2.5 s to 300 ms. It was 900 ms.\n- Ran the migration, since finance asked\n",
			),
		).toEqual(["Cut p99 from 2.5 s to 300 ms", "Ran the migration"]);
	});

	it("keeps a short entry whole, which would match too much without the rest", () => {
		expect(parseRetracted("- Kubernetes — ran it in production")).toEqual([
			"Kubernetes — ran it in production",
		]);
	});

	it.each([
		["You designed the original queue at Lumen Parcel.", true],
		["Open with how the original queue was designed by you", true],
		["Say that you fixed the original queue.", false],
		["You found and fixed the loss in the queue.", false],
		["", false],
	])("recognises the claim in %j", (text, made) => {
		expect(makesClaim(text, "that I designed the original queue")).toBe(made);
	});

	it("needs every number of a claim", () => {
		expect(makesClaim("You grew revenue by 30%.", "grew revenue by 30%")).toBe(
			true,
		);
		expect(makesClaim("You grew revenue by 12%.", "grew revenue by 30%")).toBe(
			false,
		);
	});

	it.each([
		["Led a team of 12.", "Led a team of twelve"],
		["You grew revenue by thirty percent.", "grew revenue by 30%"],
		["Saved $2M a year", "saved $2 million a year"],
	])("sees through how a number is written: %j", (text, claim) => {
		expect(makesClaim(text, claim)).toBe(true);
	});

	it.each([
		["I did not design the original queue, I joined after it shipped.", false],
		["I didn't design the original queue.", false],
		["Someone else designed the original queue.", false],
		["I designed the original queue.", true],
		["So I designed the original queue, and it did not break.", true],
		["I did not only design the original queue, I ran it.", true],
		["I didn't write the API, but I designed the original queue.", true],
	])("tells a denial from the claim: %j", (text, made) => {
		expect(claimedIn(text, "I designed the original queue")).toBe(made);
	});

	it("does not match everything when a claim has no content", () => {
		expect(makesClaim("Anything at all.", "that I")).toBe(false);
	});
});
