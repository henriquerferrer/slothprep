import { longDate } from "@slothprep/core/dates";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Levels } from "#/components/score/levels";
import { buttonClass, Empty, PageHeader, Section, Tag } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { historyQuery, weekQuery } from "#/server/workspace";

export const Route = createFileRoute("/history/")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(historyQuery)
			: undefined,
	head: () => pageTitle("History"),
	component: HistoryPage,
});

export const SOURCE_LABEL: Record<string, string> = {
	debrief: "Real interview",
	practice: "Practice",
	mock: "Mock",
	manual: "Added by hand",
};

function HistoryPage() {
	const { data } = useSuspenseQuery(historyQuery);
	return (
		<>
			<PageHeader
				title="History"
				lead="Every session in your career-ops folder, newest first."
				actions={
					<Link to="/import" className={buttonClass({ variant: "quiet" })}>
						Import a transcript
					</Link>
				}
			/>
			<ThisWeek />
			<Levels title="Your levels" scored={data.scored} />
			<Levels title="Levels in system design" scored={data.designs} />
			{data.sessions.length === 0 ? (
				<Empty>
					<p>No sessions yet. Your first mock interview will appear here.</p>
				</Empty>
			) : (
				<ul className="mb-10 divide-y border-y">
					{data.sessions.map((s) => (
						<li key={s.id}>
							<Link
								to="/history/$id"
								params={{ id: s.id }}
								className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 hover:bg-lichen/50"
							>
								<span>
									<span className="block font-bold text-lg">
										{s.design ??
											(s.company === "practice" ? "Practice" : s.company)}
										, {s.round.replace("-", " ")}
									</span>
									<span className="text-muted-foreground">
										{longDate(s.date)}, {s.questions} question
										{s.questions === 1 ? "" : "s"}
									</span>
								</span>
								<Tag tone={s.source === "debrief" ? "good" : "plain"}>
									{SOURCE_LABEL[s.source]}
								</Tag>
							</Link>
						</li>
					))}
				</ul>
			)}
			{data.problems.length > 0 && (
				<Section title="Could not be read">
					<ul className="grid gap-2">
						{data.problems.map((p) => (
							<li key={p.path}>
								<code>{p.path}</code>: {p.reason}
							</li>
						))}
					</ul>
				</Section>
			)}
		</>
	);
}

/** As career-ops counts it, when its script is there. */
function ThisWeek() {
	const { data: week } = useQuery(weekQuery);
	if (!week || week.sessions === 0) return null;
	return (
		<Section
			title="This week"
			aside={`${week.sessions} session${week.sessions === 1 ? "" : "s"}`}
		>
			<div className="grid max-w-prose gap-3">
				<p>
					{week.recurring.length > 0
						? `Came up more than once: ${new Intl.ListFormat("en").format(
								week.recurring.map((r) => r.tag.replaceAll("-", " ")),
							)}.`
						: "No topic came up twice."}
				</p>
				{week.gaps.map((g) => (
					<div key={g.company}>
						<p>
							{g.company === "practice"
								? "Still open from practice:"
								: `Still open at ${g.company}:`}
						</p>
						<ul className="list-disc pl-5">
							{g.questions.map((q) => (
								<li key={q}>{q}</li>
							))}
						</ul>
					</div>
				))}
			</div>
		</Section>
	);
}
