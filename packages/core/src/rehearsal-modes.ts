import { COMPETENCIES, type CompetencyId, competencyOf } from "./competencies";
import type { Story } from "./stories";

// Apart from rehearse.ts because the browser needs it and must not get node.

export const MODES = {
	recall: {
		label: "From memory",
		about: "Tell the whole story without looking at it.",
		seconds: 120,
	},
	compress: {
		label: "In one minute",
		about: "The same story in half the time. What can go?",
		seconds: 60,
	},
	reframe: {
		label: "For another question",
		about: "Use it to answer a question it is not filed under.",
		seconds: 120,
	},
	hostile: {
		label: "Against a sceptic",
		about: "Answer one hard challenge to the story.",
		seconds: 60,
	},
	cold: {
		label: "Cold question",
		about: "You get a question, not the story. Pick one and tell it.",
		seconds: 120,
	},
} as const;
export type Mode = keyof typeof MODES;
/** Modes that start from a story. */
export const STORY_MODES = [
	"recall",
	"compress",
	"reframe",
	"hostile",
] as const;

const QUESTIONS: Record<CompetencyId, readonly [string, string]> = {
	ownership: [
		"Tell me about a problem you took on that was not yours.",
		"When did you see something through that nobody had asked you to do?",
	],
	leadership: [
		"Tell me about a time you led people who did not report to you.",
		"Describe a decision you made for a team that not everyone liked.",
	],
	conflict: [
		"Tell me about a time you disagreed with a colleague on something important.",
		"Describe the hardest conversation you have had at work.",
	],
	influence: [
		"Tell me about a time you changed someone's mind.",
		"How did you get another team to do something that was not on their plan?",
	],
	ambiguity: [
		"Tell me about a project where nobody could say what the goal was.",
		"Describe a decision you had to make without enough information.",
	],
	failure: [
		"Tell me about something that went wrong because of you.",
		"What is a decision you would take back?",
	],
	delivery: [
		"Tell me about a deadline that looked impossible.",
		"Describe a time you had to cut scope. What did you cut?",
	],
	"technical-depth": [
		"Walk me through the hardest technical problem you have solved.",
		"Tell me about a bug that took you far too long to find.",
	],
	customer: [
		"Tell me about a time a user changed your plan.",
		"When did you push back on a request to help the customer?",
	],
	growth: [
		"Tell me about someone you helped to grow.",
		"Describe a time you gave feedback that was hard to hear.",
	],
};

const pick = <T>(list: readonly T[], n: number): T | undefined =>
	list[Math.abs(Math.trunc(n)) % list.length];

const competenciesOf = (stories: readonly Story[]) =>
	new Set(
		stories.flatMap((s) =>
			[s.theme, ...s.tags].flatMap((t) => competencyOf(t) ?? []),
		),
	);

/** What to answer. The same `n` always gives the same question. */
export function questionFor(
	mode: Exclude<Mode, "hostile">,
	story: Story,
	n: number,
): string {
	if (mode === "recall") return `Tell “${story.title}” from memory.`;
	if (mode === "compress") return `Tell “${story.title}” in one minute.`;
	return questionAmong([story], n, mode === "reframe");
}

/** A question these stories are filed under, or with `other` are not. */
export function questionAmong(
	stories: readonly Story[],
	n: number,
	other = false,
): string {
	const filed = competenciesOf(stories);
	const wanted = COMPETENCIES.filter((c) => filed.has(c.id) !== other);
	const from = wanted.length > 0 ? wanted : COMPETENCIES;
	// One question of each competency before the second of any.
	const all = [0, 1].flatMap((i) => from.map((c) => QUESTIONS[c.id][i] ?? ""));
	return pick(all, n) ?? "";
}
