import { describe, expect, it } from "vitest";
import { makesClaim, parseRetracted } from "./claims";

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

	it("does not match everything when a claim has no content", () => {
		expect(makesClaim("Anything at all.", "that I")).toBe(false);
	});
});
