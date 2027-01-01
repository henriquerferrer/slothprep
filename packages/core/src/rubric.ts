// What an answer is judged on. Every score keeps a copy, so an old score still
// says what it meant after this changes. Raise the version when it does.

export const RUBRIC_VERSION = 1;

/** In order of importance: a tie for the weakest goes to the first. */
export const DIMENSIONS = [
	{
		id: "answer",
		label: "Answers the question",
		levels: [
			"Talks about something else, or never gets to an answer.",
			"Answers part of it, or only after being asked again.",
			"Answers what was asked, early.",
			"Answers what was asked first, then adds what the interviewer needs next.",
		],
	},
	{
		id: "ownership",
		label: "Your own part",
		levels: [
			"Impossible to tell what the candidate did.",
			"Mostly the team's work; the candidate's part has to be guessed.",
			"Clear what the candidate did and decided.",
			"Clear what would not have happened without the candidate, and credit to others.",
		],
	},
	{
		id: "evidence",
		label: "Evidence and results",
		levels: [
			"Only general claims.",
			"Some specifics, but no result or a result without a size.",
			"A concrete situation with a result that can be checked.",
			"Numbers with their source or baseline, and what changed for whom.",
		],
	},
	{
		id: "judgment",
		label: "Judgment",
		levels: [
			"No reason given for decisions.",
			"Reasons given, but no alternative, cost or risk.",
			"The alternative and the trade-off are named.",
			"Trade-offs at the level of the role, and what the candidate would do differently.",
		],
	},
	{
		id: "structure",
		label: "Easy to follow",
		levels: [
			"Cannot be retold by the listener.",
			"Jumps around, or the background takes most of the answer.",
			"A clear line from situation to result.",
			"A clear line, with the point first and no detour.",
		],
	},
	{
		id: "delivery",
		label: "Delivery",
		levels: [
			"Much too long or too short, or buried in fillers and hedges.",
			"Runs over, or hedges on what matters.",
			"Right length, direct.",
			"Right length, direct and confident throughout.",
		],
	},
] as const;
export type DimensionId = (typeof DIMENSIONS)[number]["id"];

export const LEVEL_LABEL = ["Missing", "Weak", "Solid", "Strong"] as const;
