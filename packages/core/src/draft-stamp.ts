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
	/** The last save of an earlier page whose unsent code this one goes on with. */
	after: WrittenBySchema.optional(),
});
type WrittenBy = z.infer<typeof WrittenBySchema>;
export type DraftStamp = z.infer<typeof DraftStampSchema>;

/** A change of an assistant that was applied. It is sent along with the code. */
export const TakenSchema = z.object({
	/** Made up by the page, which may have to send it twice. */
	key: z.string().min(1).max(100),
	/** Of the answer, and which of its changes, from 0. */
	n: z.number().int().positive(),
	edit: z.number().int().nonnegative(),
	/** The code right after it was applied. */
	files: z.record(z.string().max(200), z.string().max(200_000)),
});
export type Taken = z.infer<typeof TakenSchema>;

/**
 * Whether a save may replace what `current` wrote. "late" was overtaken by a
 * newer save from its own page; "conflict" would undo another page's work.
 */
export function place(
	stamp: DraftStamp,
	current: WrittenBy | null,
): "next" | "late" | "conflict" {
	if (!current) return "next";
	const { writer, seq } = current;
	if (stamp.writer === writer) return stamp.seq < seq ? "late" : "next";
	const { base, after } = stamp;
	return (base?.writer === writer && base.seq === seq) ||
		(after?.writer === writer && seq <= after.seq)
		? "next"
		: "conflict";
}
