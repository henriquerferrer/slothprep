import { describe, expect, it } from "vitest";
import { checkedText } from "./quotes";

const said = ["I cut the latency by 40 percent. Then we moved on to the next."];
const kept = (text: string) => checkedText(text, said).text;

describe("free text that quotes", () => {
	it("drops a made-up quote whole, also over several sentences", () => {
		const made = "I saved the company. I got a raise and a bonus.";
		for (const q of [
			`"${made}"`,
			`“${made}”`,
			`«${made}»`,
			`‘${made}’`,
			`'${made}'`,
		]) {
			expect(kept(`The result is clear. You said ${q} That is strong.`)).toBe(
				"The result is clear. That is strong.",
			);
		}
	});

	it("keeps what was said, and apostrophes", () => {
		for (const text of [
			'You said "I cut the latency by 40 percent. Then we moved on."',
			"You don't say who decided, and the team's part isn't clear.",
		]) {
			expect(kept(text)).toBe(text);
		}
	});

	it("leaves no half sentence behind", () => {
		expect(
			kept('Start early. Ask yourself "what was my part in this?" next time.'),
		).toBe("Start early.");
	});
});
