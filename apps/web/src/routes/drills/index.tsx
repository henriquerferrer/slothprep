import { localDay, longDate } from "@slothprep/core/dates";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { buttonClass, PageHeader, Tag } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { drillsQuery } from "#/server/drills";

export const Route = createFileRoute("/drills/")({
	validateSearch: z.object({
		/** For an interview that allows one. */
		with: z.literal("assistant").optional().catch(undefined),
	}),
	loader: ({ context }) => context.queryClient.ensureQueryData(drillsQuery),
	head: () => pageTitle("Drills"),
	component: DrillsPage,
});

function DrillsPage() {
	const assisted = Route.useSearch().with === "assistant";
	const { data } = useSuspenseQuery(drillsQuery);
	return (
		<>
			<PageHeader
				title="Drills"
				lead={
					assisted
						? "Choose one to do with an assistant. It proposes changes, and you decide."
						: "Build something in stages, against the clock, with tests you cannot see. No code completion, as in the room."
				}
				actions={
					<Link
						to="/drills/problems"
						className={buttonClass({ variant: "quiet" })}
					>
						Log a problem
					</Link>
				}
			/>
			<ul className="mb-10 divide-y border-y">
				{data.map((d) => (
					<li key={d.id}>
						<Link
							to="/drills/$id"
							params={{ id: d.id }}
							search={
								assisted || (d.dueAssisted && !d.due)
									? { with: "assistant" }
									: {}
							}
							className="grid gap-x-8 gap-y-2 py-4 hover:bg-lichen/50 sm:grid-cols-[1fr_auto] sm:items-center"
						>
							<span>
								<span className="block font-bold text-lg">{d.title}</span>
								<span className="text-muted-foreground">{d.summary}</span>
							</span>
							<span className="flex items-center gap-3 sm:justify-end">
								<span className="tabular whitespace-nowrap text-muted-foreground">
									{d.minutes} min
								</span>
								{d.dueAssisted && !d.open && (
									<Tag tone="due">Due with an assistant</Tag>
								)}
								<Progress {...d} />
							</span>
							{d.last && (
								<span className="text-muted-foreground text-sm sm:col-span-2">
									Last practised {longDate(localDay(d.last))}
								</span>
							)}
						</Link>
					</li>
				))}
			</ul>
		</>
	);
}

function Progress({
	open,
	due,
	attempts,
	best,
	levels,
}: {
	open: boolean;
	due: boolean;
	attempts: number;
	best: number;
	levels: number;
}) {
	if (open) return <Tag tone="due">In progress</Tag>;
	if (due) return <Tag tone="due">Due</Tag>;
	if (attempts === 0) return <Tag>{levels} levels</Tag>;
	return (
		<Tag tone={best === levels ? "good" : "plain"}>
			Reached {best} of {levels}
		</Tag>
	);
}
