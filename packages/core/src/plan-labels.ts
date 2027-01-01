// Apart from plan.ts because the browser needs it and must not get node.

export const STANCES = ["go-deep", "gap", "probed", "nice-to-have"] as const;
export const STANCE_LABEL: Record<(typeof STANCES)[number], string> = {
	"go-deep": "Go deep",
	gap: "A gap to close",
	probed: "Will be probed",
	"nice-to-have": "Nice to have",
};
