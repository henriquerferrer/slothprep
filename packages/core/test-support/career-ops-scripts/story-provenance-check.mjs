// Stands in for the script of this name in tests: same call, same form of
// answer. Written for slothprep; nothing of career-ops is in it.
if (!process.env.CAREER_OPS_ROOT) process.exit(1);
console.log(
	JSON.stringify({
		existing: [
			{
				story: "The queue that ate Tuesday",
				claim: "0.5%",
				pattern: "percent",
			},
		],
		supportedByResume: [],
		derivedUnverified: [
			{ story: "Saying no to the rewrite", claim: "60%", pattern: "percent" },
		],
		userCannotConfirm: [],
		malformed: [],
		lowConfidence: null,
	}),
);
