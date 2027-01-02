import { clock, localDay, longDate } from "@slothprep/core/dates";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { NotFound } from "#/components/not-found";
import { Button, ErrorNote, PageHeader, Section } from "#/components/ui";
import { pageTitle, problemText } from "#/lib/page";
import { drillQuery, startDrill } from "#/server/drills";

export const Route = createFileRoute("/drills/$id")({
	validateSearch: z.object({
		/** The way in which it is due, or asked for in an interview. */
		with: z.literal("assistant").optional().catch(undefined),
	}),
	loader: ({ context, params }) =>
		context.queryClient.ensureQueryData(drillQuery(params.id)),
	head: ({ loaderData }) => pageTitle(loaderData?.title ?? "Drill"),
	component: DrillPage,
});

function DrillPage() {
	const { id } = Route.useParams();
	const assisted = Route.useSearch().with === "assistant";
	const navigate = Route.useNavigate();
	const { data: drill } = useSuspenseQuery(drillQuery(id));
	const start = useMutation({
		mutationFn: (assisted: boolean) => startDrill({ data: { id, assisted } }),
		onSuccess: (attempt) =>
			navigate({ to: "/drills/attempts/$id", params: { id: attempt } }),
	});
	if (!drill) return <NotFound what="drill" />;
	const open = drill.attempts.find((a) => a.id === drill.open);
	return (
		<>
			<PageHeader
				title={drill.title}
				lead={drill.summary}
				actions={
					drill.open ? (
						<Button
							onClick={() => start.mutate(false)}
							disabled={start.isPending}
						>
							Continue
						</Button>
					) : (
						// What it is due for is the main button.
						[!assisted, assisted].map((withOne) => (
							<Button
								key={String(withOne)}
								variant={withOne === assisted ? "primary" : "quiet"}
								onClick={() => start.mutate(withOne)}
								disabled={start.isPending}
							>
								{withOne
									? "Start with an assistant"
									: assisted
										? "Start alone"
										: "Start the clock"}
							</Button>
						))
					)
				}
			/>
			{assisted && (
				<p className="max-w-prose pb-6">
					You came to do this one with an assistant.
					{open &&
						!open.assisted &&
						" An attempt alone is still open. End it first."}
				</p>
			)}
			{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
			<div className="grid gap-x-12 lg:grid-cols-2">
				<Section title="Levels" aside={`${drill.minutes} minutes`}>
					<ol className="divide-y border-y">
						{drill.levels.map((l, i) => (
							<li key={l.title} className="flex justify-between gap-4 py-3">
								<span>
									{i + 1}. {l.title}
								</span>
								<span className="tabular text-muted-foreground">
									{l.minutes} min
								</span>
							</li>
						))}
					</ol>
					<p className="max-w-prose pt-4 text-muted-foreground">
						You see each level once the one before it passes, and every earlier
						test must keep passing. Talk out loud as you go.
					</p>
					<p className="max-w-prose pt-3 text-muted-foreground">
						With an assistant you can ask an AI next to your code, as some
						interviews allow now. Afterwards you see how well you used it. It
						counts apart from drills you do alone.
					</p>
				</Section>
				<Section title="Your attempts">
					{drill.attempts.length === 0 ? (
						<p className="text-muted-foreground">None yet.</p>
					) : (
						<ul className="divide-y border-y">
							{drill.attempts.map((a) => (
								<li key={a.id}>
									<Link
										to="/drills/attempts/$id"
										params={{ id: a.id }}
										className="flex min-h-11 flex-wrap justify-between gap-x-4 py-3 hover:bg-lichen/50"
									>
										<span className="font-semibold">
											{longDate(localDay(a.startedAt))}
											{a.assisted && ", with an assistant"}
										</span>
										<span className="tabular text-muted-foreground">
											{a.finishedAt
												? `${a.passed.length} of ${drill.levels.length} levels in ${clock(a.passed.reduce((n, p) => n + p.seconds, 0))}`
												: a.id === drill.open
													? "In progress"
													: "Not finished"}
										</span>
									</Link>
								</li>
							))}
						</ul>
					)}
				</Section>
			</div>
		</>
	);
}
