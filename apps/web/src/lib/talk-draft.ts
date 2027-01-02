import { TalkPartsSchema } from "@slothprep/core/talk-setup";
import { z } from "zod";

// A talk that is going on is kept in this browser until it is over, so leaving
// the page or closing the browser does not lose it.

const PREFIX = "talk-";
const A_DAY = 86_400_000;
export const talkDraftKey = (run: string) => `${PREFIX}${run}`;

export const TalkSetupSchema = z.object({
	minutes: z.number(),
	during: z.number(),
	after: z.number(),
	audience: z.string(),
});
export type TalkSetup = z.infer<typeof TalkSetupSchema>;

const DraftSchema = z.object({
	deck: z.string(),
	setup: TalkSetupSchema,
	startedAt: z.iso.datetime(),
	slides: z
		.array(z.object({ title: z.string(), body: z.string(), notes: z.string() }))
		.min(1),
	slide: z.number().int(),
	parts: TalkPartsSchema,
	typed: z.record(z.string(), z.string()),
	/** To a question of the panel, not sent yet. */
	answer: z.string(),
});

/** Whether anything was said, aloud or typed. */
export const saidSomething = (d: {
	parts: readonly unknown[];
	typed: Readonly<Record<string, string>>;
	answer: string;
}) =>
	d.parts.length > 0 ||
	d.answer.trim() !== "" ||
	Object.values(d.typed).some((t) => t.trim());

export type TalkDraft = z.infer<typeof DraftSchema> & { run: string };

/** Talks that were begun in this browser and not ended, newest first. */
export function unfinishedTalks(): TalkDraft[] {
	const found: TalkDraft[] = [];
	try {
		for (const key of Object.keys(localStorage)) {
			if (!key.startsWith(PREFIX)) continue;
			try {
				const draft = DraftSchema.parse(
					JSON.parse(localStorage.getItem(key) ?? ""),
				);
				if (saidSomething(draft)) {
					found.push({ ...draft, run: key.slice(PREFIX.length) });
				} else if (Date.now() - Date.parse(draft.startedAt) > A_DAY) {
					// Opened and left without a word.
					localStorage.removeItem(key);
				}
			} catch {
				// Not written by this version. It stays where it is.
			}
		}
	} catch {
		// Storage can be off, and then nothing was kept.
	}
	return found.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
