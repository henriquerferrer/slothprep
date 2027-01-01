import type { Heard } from "@slothprep/core/voice";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Sound goes from the page to this machine's own server and no further.

/** Names one stretch of listening, so two tabs cannot mix their answers. */
const Key = z.object({ key: z.uuid() });

const getVoice = createServerFn({ method: "GET" }).handler(async () => {
	const { voiceInstalled } = await import("./voice.server");
	return { installed: voiceInstalled() };
});
export const voiceQuery = queryOptions({
	queryKey: ["files", "voice"],
	queryFn: () => getVoice(),
	staleTime: 0,
});

export const startListening = createServerFn({ method: "POST" })
	.validator(Key)
	.handler(async ({ data }): Promise<Heard> => {
		const { listen } = await import("./voice.server");
		return listen(data.key);
	});

export const hearMore = createServerFn({ method: "POST" })
	.validator(
		Key.extend({
			/** 16 bit mono at HEARING_RATE. A minute is far more than one piece. */
			pcm: z.base64().max(2_600_000),
			/** Silence does not end the answer. */
			hold: z.boolean(),
		}),
	)
	.handler(async ({ data }): Promise<Heard> => {
		const { listening } = await import("./voice.server");
		return listening(data.key).hear(data.pcm, { hold: data.hold });
	});

export const stopListening = createServerFn({ method: "POST" })
	.validator(Key)
	.handler(async ({ data }): Promise<Heard> => {
		const { listening } = await import("./voice.server");
		return listening(data.key).finish();
	});
