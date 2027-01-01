import { z } from "zod";

// Apart from attempts.ts because the browser needs it and must not get node:fs.

export const WrittenBySchema = z.object({
	/** One open page. Each numbers its own saves. */
	writer: z.string().min(1).max(100),
	seq: z.number().int().nonnegative(),
});
export const DraftStampSchema = WrittenBySchema.extend({
	/** The save this page started from. */
	base: WrittenBySchema.nullable(),
});
export type DraftStamp = z.infer<typeof DraftStampSchema>;
