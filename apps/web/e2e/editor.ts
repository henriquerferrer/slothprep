import type { Locator } from "@playwright/test";

/**
 * Replaces the code the way a person does. Playwright's `fill` selects in the
 * page before the editor knows about it, and then sometimes only the first line
 * is replaced.
 */
export async function write(editor: Locator, text: string) {
	await editor.press("ControlOrMeta+a");
	await editor.page().keyboard.insertText(text);
}
