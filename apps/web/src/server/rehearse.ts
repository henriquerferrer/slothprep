import { MODES, type Mode } from "@slothprep/core/rehearsal-modes";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const StoryId = z.string().min(1).max(300);
export const ModeSchema = z.enum(Object.keys(MODES) as [Mode, ...Mode[]]);

export const askChallenge = createServerFn({ method: "POST" })
	.validator(
		z.object({
			story: StoryId,
			earlier: z.array(z.string().max(1000)).max(20),
		}),
	)
	.handler(async ({ data }) => {
		const { challenge } = await import("./rehearse.server");
		return challenge(data.story, data.earlier);
	});

const TellSchema = z.object({
	/** Made by the page, so the same telling sent twice counts once. */
	ref: z.string().min(8).max(100),
	story: StoryId,
	mode: ModeSchema,
	question: z.string().max(1000),
	text: z.string().min(1).max(50_000),
	/** Measured while it was said. Null when it was typed. */
	seconds: z.number().min(0).max(36_000).nullable(),
});
export type TellInput = z.infer<typeof TellSchema>;

export const tellStory = createServerFn({ method: "POST" })
	.validator(TellSchema)
	.handler(async ({ data }) => {
		const { tell } = await import("./rehearse.server");
		return tell(data);
	});
export type Told = Awaited<ReturnType<typeof tellStory>>;
