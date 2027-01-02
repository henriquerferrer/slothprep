import { bestStory } from "@slothprep/core/career-ops-scripts";
import { measureAnswer } from "@slothprep/core/measure";
import { claimsNotToMake, houseRules } from "@slothprep/core/plan";
import {
	challengeFor,
	checkTelling,
	rateTelling,
} from "@slothprep/core/rehearse";
import { record, schedule, withdraw } from "@slothprep/core/schedule";
import { env } from "#/env";
import { confidentialNames } from "./mock.server";
import { workspace } from "./open.server";
import type { TellInput } from "./rehearse";

function open(id: string) {
	const ws = workspace();
	const { stories } = ws.stories();
	const story = stories.find((s) => s.id === id);
	if (!story) throw new Error("This story is not in your bank any more.");
	return { ws, stories, story };
}

export const challenge = (id: string, earlier: string[]) =>
	challengeFor(open(id).story, earlier, {
		model: env.SLOTHPREP_INTERVIEWER_MODEL,
	});

export async function tell(input: TellInput) {
	const { ws, stories, story } = open(input.story);
	const telling = await checkTelling(
		story,
		{
			mode: input.mode,
			question: input.question,
			text: input.text,
			seconds: input.seconds,
		},
		{
			model: env.SLOTHPREP_GRADER_MODEL,
			// What another story must not claim is no business of this one.
			retracted: claimsNotToMake(ws, []),
			rules: houseRules(ws),
		},
	);
	const rating = rateTelling(telling);
	const { fillers, names } = measureAnswer(input.text, {
		seconds: telling.seconds,
		names: confidentialNames(),
	});
	const result = {
		...telling,
		spoken: input.seconds !== null,
		rating,
		fillers,
		names,
		anchors: story.anchors,
		/** Another story that career-ops finds closer to the question. */
		closer: null as { id: string; title: string } | null,
		due: null as string | null,
		progressProblem: null as string | null,
	};
	if (input.mode === "cold") {
		const title = await bestStory(ws.root, input.question);
		const best = stories.find((s) => s.title === title);
		if (best && best.id !== story.id) {
			result.closer = { id: best.id, title: best.title };
		}
	}
	// One answer to a sceptic does not show that the story is remembered.
	if (input.mode === "hostile") return result;
	const key = `story:${story.id}`;
	try {
		const progress = workspace().updateProgress((p) =>
			record(
				withdraw(p, input.ref),
				{ key, kind: "story", title: story.title },
				{
					ref: input.ref,
					at: new Date().toISOString(),
					rating,
					seconds: telling.seconds,
					limit: telling.limit,
				},
			),
		);
		result.due = schedule(progress).find((i) => i.key === key)?.due ?? null;
	} catch (e) {
		result.progressProblem =
			e instanceof Error ? e.message : "This telling could not be counted.";
	}
	return result;
}
