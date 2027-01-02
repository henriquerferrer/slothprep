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

/** A system design is not a story about the candidate. */
/** "from" is how many steps a design needs before this can be judged. */
export const DESIGN_DIMENSIONS = [
	{
		id: "scope",
		from: 1,
		label: "Requirements and scope",
		levels: [
			"Starts to build without saying what is needed.",
			"Lists features, but no sizes or limits, or never uses them.",
			"Says what is in, what is out, and the numbers that matter.",
			"The numbers and what may never happen decide the design later on.",
		],
	},
	{
		id: "model",
		from: 2,
		label: "Data and API",
		levels: [
			"Unclear what is stored or how it is called.",
			"Data and calls exist but do not cover the requirements.",
			"Keys, fields and calls fit what was required.",
			"They also settle repeats, order and change over time.",
		],
	},
	{
		id: "architecture",
		from: 4,
		label: "The whole design",
		levels: [
			"The parts do not add up to something that works.",
			"The usual parts, without saying what each is for.",
			"One request can be followed from start to end, and every part has a reason.",
			"As simple as the requirements allow, and clear what changes when they grow.",
		],
	},
	{
		id: "depth",
		from: 5,
		label: "Depth where it is hard",
		levels: [
			"Stays on the surface everywhere.",
			"Names the hard part but not how it works.",
			"Explains at least one hard part down to what is stored and when.",
			"Finds the hard parts without help and solves them in detail.",
		],
	},
	{
		id: "trade-offs",
		from: 4,
		label: "Trade-offs",
		levels: [
			"No reason given for choices.",
			"Reasons given, but no alternative or cost.",
			"The alternative and what the choice costs are named.",
			"Choices follow from this problem's numbers, with the point at which they would change.",
		],
	},
	{
		id: "failure",
		from: 5,
		label: "Failure and operation",
		levels: [
			"Assumes that everything works.",
			"Says that something can fail, but not what happens then.",
			"Says what happens to requests and data when a part fails, and how it is noticed.",
			"Covers overload, repeated messages and bringing it out safely.",
		],
	},
] as const;

export type DimensionId =
	(typeof DIMENSIONS)[number]["id"] | (typeof DESIGN_DIMENSIONS)[number]["id"];

export const LEVEL_LABEL = ["Missing", "Weak", "Solid", "Strong"] as const;

/** Practised with a design, not with a question in a mock interview. */
export const isDesignDimension = (id: string) =>
	DESIGN_DIMENSIONS.some((d) => d.id === id);
