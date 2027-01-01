// The competencies the coverage grid checks, and the free-form tags that count
// towards each. career-ops tags are kebab-case and not a fixed list.

export const COMPETENCIES = [
	{
		id: "ownership",
		label: "Ownership",
		tags: ["ownership", "initiative", "accountability", "bias-for-action"],
	},
	{
		id: "leadership",
		label: "Leadership",
		tags: ["leadership", "team-leadership", "people-management", "delegation"],
	},
	{
		id: "conflict",
		label: "Conflict",
		tags: [
			"conflict",
			"disagreement",
			"stakeholder-conflict",
			"difficult-conversations",
		],
	},
	{
		id: "influence",
		label: "Influence",
		tags: [
			"influence",
			"persuasion",
			"stakeholder-management",
			"cross-functional",
			"communication",
		],
	},
	{
		id: "ambiguity",
		label: "Ambiguity",
		tags: ["ambiguity", "uncertainty", "problem-framing", "strategy"],
	},
	{
		id: "failure",
		label: "Failure",
		tags: ["failure", "mistake", "mistakes", "incident", "learning"],
	},
	{
		id: "delivery",
		label: "Delivery",
		tags: [
			"delivery",
			"prioritization",
			"deadline",
			"execution",
			"project-management",
			"planning",
		],
	},
	{
		id: "technical-depth",
		label: "Technical depth",
		tags: [
			"technical-depth",
			"debugging",
			"reliability",
			"architecture",
			"system-design",
			"performance",
			"scale",
			"scalability",
			"technical",
		],
	},
	{
		id: "customer",
		label: "Customer",
		tags: [
			"customer",
			"customer-focus",
			"user-empathy",
			"product-sense",
			"product",
		],
	},
	{
		id: "growth",
		label: "Growing others",
		tags: [
			"growth",
			"mentoring",
			"mentorship",
			"coaching",
			"hiring",
			"feedback",
		],
	},
] as const;

export type CompetencyId = (typeof COMPETENCIES)[number]["id"];

const BY_TAG = new Map<string, CompetencyId>(
	COMPETENCIES.flatMap((c) => c.tags.map((t) => [t, c.id] as const)),
);

export function competencyOf(tag: string): CompetencyId | null {
	return (
		BY_TAG.get(
			tag
				.trim()
				.toLowerCase()
				.replace(/[\s_]+/g, "-"),
		) ?? null
	);
}
