// Stands in for the script of this name in tests: same call, same form of
// answer. Written for slothprep; nothing of career-ops is in it.
if (!process.env.CAREER_OPS_ROOT) process.exit(1);
console.log(
	JSON.stringify({
		metadata: {
			range: { from: "2026-12-14", to: "2026-12-20" },
			sessionsInRange: 2,
		},
		companies: [],
		competencyTagCounts: [
			{ tag: "conflict", count: 2 },
			{ tag: "logistics", count: 1 },
		],
		recurringCompetencies: [{ tag: "conflict", count: 2 }],
		recurringGaps: [
			{
				company: "Northwind Robotics",
				gaps: ["🔴 How do you know that no parcel update got lost? — counting"],
			},
		],
	}),
);
