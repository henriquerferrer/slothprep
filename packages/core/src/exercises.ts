import type { Round } from "./sessions";

// Which exercise prepares for which interview, from the words people use.

export type Exercise =
	| { kind: "design" | "talk" | "assisted" | "drill" }
	| { kind: "mock"; round: Round };

const KINDS = [
	["design", /system.?design|architect|design (?:round|interview)/i],
	["talk", /presentation|present (?:it|your|to)|take.?home|case study/i],
	[
		"assisted",
		// "AI" only as written: "maintain" and "email" have it too.
		/(?:\bAI\b|\bLLM|\b[Cc]opilot|\b[Aa]gentic).*\b(?:[Cc]od|[Pp]rogram|[Pp]air)|\b(?:[Cc]od|[Pp]rogram|[Pp]air).*(?:\bAI\b|\bLLM|\b[Cc]opilot|\b[Aa]gentic)|\b(?:[Ww]ith|[Uu]sing) (?:an? )?(?:AI|LLM|[Cc]opilot)\b/,
	],
	[
		"drill",
		/\bcod(?:e|ing)\b|technical|live.?cod|pair.?program|shared editor|algorithm/i,
	],
] as const;
const ROUNDS: [Round, RegExp][] = [
	["hiring-manager", /hiring.?manager|\bHM\b/i],
	["technical", /technical/i],
	["onsite", /on.?site|(?<!feedback )\bloop\b|super.?day/i],
	["final", /\bfinal\b|\bexecutive\b|\bCEO\b|\bCTO\b/i],
	["behavioral", /behaviou?ral|values|culture/i],
	["screen", /recruiter|(?<!\b(?:your|the|a|share) )screen(?!.?shar)|\bHR\b/i],
];

/** What an interview is not, and codes that are no code. */
const ASIDE =
	/\b(?:no|not|without(?: any)?|non)[\s-]+(?:live[\s-]+)?(?:coding|code|technical|system design|presentation|algorithms?)\b|\b(?:dial.?in|access|meeting|join|pass|zip)[\s-]?code\b|\bcode:?\s*\d+/gi;

/** Never empty: talking is always worth practising. */
export function exercisesFor(about: string): Exercise[] {
	const text = about.replace(ASIDE, "");
	const kinds = KINDS.filter(([, re]) => re.test(text)).map(([kind]) => kind);
	const found: Exercise[] = kinds
		// With an assistant it is the same drill in another way.
		.filter((k) => k !== "drill" || !kinds.includes("assisted"))
		.map((kind) => ({ kind }));
	const round = ROUNDS.find(([, re]) => re.test(text))?.[0];
	if (round) return [...found, { kind: "mock", round }];
	return found.length > 0 ? found : [{ kind: "mock", round: "behavioral" }];
}
