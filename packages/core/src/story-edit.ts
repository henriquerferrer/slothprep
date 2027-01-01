import { createHash } from "node:crypto";
import type { z } from "zod";
import {
	parseStoryBank,
	type Story,
	type StoryPatch,
	StorySchema,
	updateStory,
} from "./stories";
import { STORY_BANK, type Workspace } from "./workspace";

/** Names what a story says now, to notice a change between read and save. */
export const versionOf = ({ line: _, id: __, ...story }: Story) =>
	createHash("sha256").update(JSON.stringify(story)).digest("hex").slice(0, 16);

const TEXTS = ["situation", "task", "action", "result", "reflection"] as const;

/** The story as the editor opened it, to recognise it after a change. */
export const OpenedStorySchema = StorySchema.pick({
	title: true,
	situation: true,
	task: true,
	action: true,
	result: true,
	reflection: true,
});
export type OpenedStory = z.infer<typeof OpenedStorySchema>;

export type StorySave =
	{ saved: true; id: string } | { saved: false; story: Story; version: string };

/**
 * Saves only if the story still reads as it did when editing began. Otherwise
 * returns what it says now, so the edit can be repeated knowingly.
 */
export function saveStoryEdit(
	ws: Pick<Workspace, "read" | "write">,
	edit: {
		id: string;
		version: string;
		opened: OpenedStory;
		patch: StoryPatch;
	},
): StorySave {
	const text = ws.read(STORY_BANK) ?? "";
	const { stories } = parseStoryBank(text);
	const named = stories.find((s) => s.id === edit.id);
	// Ids come from titles, so a story added above can take this one's id.
	const same =
		named && versionOf(named) === edit.version
			? named
			: stories.find((s) => versionOf(s) === edit.version);
	if (same) {
		ws.write(STORY_BANK, updateStory(text, same.id, edit.patch), {
			expected: text,
		});
		return { saved: true, id: same.id };
	}
	// Only offer to go on when it is clearly the same story: one with its title,
	// and at least half of its text as it was.
	const texts = TEXTS.filter((f) => edit.opened[f]);
	const titled = stories.filter((s) => s.title === edit.opened.title);
	const [found, second] = titled.filter(
		(s) =>
			texts.filter((f) => s[f] === edit.opened[f]).length * 2 >= texts.length,
	);
	if (!found) {
		throw new Error(
			"This story is no longer in your story bank, or it was rewritten. Copy what you need from here before you leave.",
		);
	}
	if (second) {
		throw new Error(
			"There is more than one story with this title now, so slothprep cannot tell which one you were editing. Copy what you need from here, then open the right one.",
		);
	}
	return { saved: false, story: found, version: versionOf(found) };
}
