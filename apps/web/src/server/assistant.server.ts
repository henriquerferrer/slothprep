import {
	ASSISTANT_SYSTEM,
	type Assistant,
	openAssistant,
} from "@slothprep/core/ai-drill";
import { openChat } from "@slothprep/core/claude";
import { env } from "#/env";
import { drillRoom } from "./drills.server";

let opened: Assistant | undefined;
export const assistant = () => {
	opened ??= openAssistant(drillRoom().attempts, {
		chat: () =>
			openChat({
				system: ASSISTANT_SYSTEM,
				model: env.SLOTHPREP_INTERVIEWER_MODEL,
				timeoutMs: 180_000,
			}),
	});
	return opened;
};

/** What was said, without the code it was said about. */
export function talkState(id: string) {
	try {
		const { events, asking } = assistant().talk(id);
		return {
			asking,
			problem: null,
			events: events.map((e) =>
				e.type === "reply" || e.type === "prompt"
					? { type: e.type, n: e.n, text: e.text }
					: { type: e.type, n: e.n, edit: e.edit },
			),
		};
	} catch (e) {
		return {
			asking: false,
			problem: e instanceof Error ? e.message : "It could not be read.",
			events: [],
		};
	}
}
