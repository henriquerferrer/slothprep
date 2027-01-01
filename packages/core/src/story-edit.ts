import { createHash } from "node:crypto";
import {
	parseStoryBank,
	type Story,
	type StoryPatch,
	updateStory,
} from "./stories";
import { STORY_BANK, type Workspace } from "./workspace";

/** Names what a story says now, to notice a change between read and save. */
export const versionOf = ({ line: _, id: __, ...story }: Story) =>
	createHash("sha256").update(JSON.stringify(story)).digest("hex").slice(0, 16);

export type StorySave =
	{ saved: true; id: string } | { saved: false; story: Story; version: string };

/**
 * Saves only if the story still reads as it did when editing began. Otherwise
 * returns what it says now, so the edit can be repeated knowingly.
 */
export function saveStoryEdit(
	ws: Pick<Workspace, "read" | "write">,
	edit: { id: string; version: string; patch: StoryPatch },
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
	if (!named) {
		throw new Error(
			"This story is no longer in your story bank. Copy what you need from here before you leave.",
		);
	}
	if (stories.filter((s) => s.title === named.title).length > 1) {
		throw new Error(
			"There is more than one story with this title now, so slothprep cannot tell which one you were editing. Give them different titles in the file. Copy what you need from here first.",
		);
	}
	return { saved: false, story: named, version: versionOf(named) };
}
