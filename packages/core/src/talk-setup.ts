import { z } from "zod";

// Apart from presentation.ts because the browser needs it and must not get node.

export const TalkPartSchema = z.object({
	/** Position in the deck, from 0. */
	slide: z.number().int().min(0),
	text: z.string().max(100_000),
	/** Measured. Null when it was typed. */
	seconds: z.number().min(0).nullable(),
	/** What the panel asked, when this is an answer. */
	question: z.string().max(2000).nullable(),
});
export type TalkPart = z.infer<typeof TalkPartSchema>;
export const TalkPartsSchema = z.array(TalkPartSchema).max(2000);

/** After which slides the panel cuts in. Spread out, never after the last. */
export function interruptAfter(slides: number, count: number): number[] {
	const all = Array.from({ length: Math.max(0, count) }, (_, i) =>
		Math.round(((i + 1) * (slides - 1)) / (count + 1)),
	);
	return [...new Set(all)].filter((s) => s < slides - 1);
}
