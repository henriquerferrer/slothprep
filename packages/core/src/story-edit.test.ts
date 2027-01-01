import { describe, expect, it, vi } from "vitest";
import { parseStoryBank } from "./stories";
import { saveStoryEdit, versionOf } from "./story-edit";

const story = (title: string, action: string, reflection = "r") =>
	`### ${title}\n**A (Action):** ${action}\n**Reflection:** ${reflection}\n`;

function bank(text: string) {
	const file = { text };
	return {
		file,
		read: () => file.text,
		write: vi.fn((_path: string, next: string) => {
			file.text = next;
		}),
	};
}
/** What the editor holds from when it opened the story. */
const openedIn = (text: string, id: string) => {
	const found = parseStoryBank(text).stories.find((s) => s.id === id);
	if (!found) throw new Error(`no ${id}`);
	return { version: versionOf(found), opened: found };
};

describe("saveStoryEdit", () => {
	it("saves, and passes on what it read so a later change is refused", () => {
		const text = story("On call", "a");
		const ws = bank(text);
		const from = openedIn(text, "on-call");
		expect(
			saveStoryEdit(ws, { id: "on-call", ...from, patch: { action: "b" } }),
		).toEqual({ saved: true, id: "on-call" });
		expect(ws.write).toHaveBeenCalledWith(
			"interview-prep/story-bank.md",
			story("On call", "b"),
			{ expected: text },
		);
	});

	it("does not mind another story changing length above it", () => {
		const from = openedIn(story("On call", "a"), "on-call");
		const ws = bank(
			`${story("Other", "x")}\nA note.\n\n${story("On call", "a")}`,
		);
		expect(
			saveStoryEdit(ws, { id: "on-call", ...from, patch: { action: "b" } })
				.saved,
		).toBe(true);
	});

	it("returns what the story says now when it changed", () => {
		const from = openedIn(story("On call", "a"), "on-call");
		const ws = bank(story("On call", "a", "written elsewhere"));
		const result = saveStoryEdit(ws, {
			id: "on-call",
			...from,
			patch: { reflection: "mine" },
		});
		expect(result).toMatchObject({
			saved: false,
			story: { reflection: "written elsewhere" },
		});
		expect(ws.write).not.toHaveBeenCalled();
		if (result.saved) return;
		saveStoryEdit(ws, {
			id: "on-call",
			...from,
			version: result.version,
			patch: { reflection: "mine" },
		});
		expect(ws.file.text).toBe(story("On call", "a", "mine"));
	});

	it("follows a story when another one takes its title above it", () => {
		const from = openedIn(story("On call", "a"), "on-call");
		const ws = bank(story("On call", "someone else") + story("On call", "a"));
		expect(
			saveStoryEdit(ws, { id: "on-call", ...from, patch: { action: "b" } }),
		).toEqual({ saved: true, id: "on-call-2" });
		expect(ws.file.text).toBe(
			story("On call", "someone else") + story("On call", "b"),
		);
	});

	it("refuses when it cannot tell which story was being edited", () => {
		const from = openedIn(story("On call", "a"), "on-call");
		const ws = bank(story("On call", "x") + story("On call", "a changed"));
		expect(() =>
			saveStoryEdit(ws, { id: "on-call", ...from, patch: { action: "b" } }),
		).toThrow(/more than one story/);
		expect(ws.write).not.toHaveBeenCalled();
	});

	it("refuses a different story that now has the title", () => {
		const text =
			story("Outage", "first", "r1") + story("Outage", "second", "r2");
		const from = openedIn(text, "outage");
		const ws = bank(story("Outage", "second", "r2"));
		expect(() =>
			saveStoryEdit(ws, { id: "outage", ...from, patch: { action: "b" } }),
		).toThrow(/no longer in your story bank/);
		expect(ws.write).not.toHaveBeenCalled();
	});

	it("refuses a story that only shares a line with the one that is gone", () => {
		const four = (title: string, s: string, rest: string) =>
			`### ${title}\n**S (Situation):** ${s}\n**A (Action):** ${rest}\n**R (Result):** ${rest}\n`;
		const from = openedIn(four("Outage", "same", "x"), "outage");
		for (const other of [
			four("Outage", "same", "y"),
			four("Vendor", "same", "x"),
		]) {
			const ws = bank(other);
			expect(() =>
				saveStoryEdit(ws, { id: "outage", ...from, patch: { action: "b" } }),
			).toThrow(/no longer in your story bank/);
		}
	});

	it("finds a changed story whose id went to a similar title", () => {
		const from = openedIn(story("Ship it", "a", "r1"), "ship-it");
		const ws = bank(
			story("Ship it!", "other", "r2") + story("Ship it", "a", "changed"),
		);
		expect(
			saveStoryEdit(ws, { id: "ship-it", ...from, patch: { action: "b" } }),
		).toMatchObject({ saved: false, story: { id: "ship-it-2" } });
	});

	it("says so when the story is gone", () => {
		expect(() =>
			saveStoryEdit(bank(""), {
				...openedIn(story("On call", "a"), "on-call"),
				id: "on-call",
				patch: {},
			}),
		).toThrow(/no longer in your story bank/);
	});
});
