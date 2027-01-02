import { localDay, longDate } from "@slothprep/core/dates";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { DeckForm } from "#/components/present/deck-form";
import { UnfinishedTalks } from "#/components/present/unfinished";
import { Empty, ErrorNote, PageHeader, Section } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { decksQuery, saveDeck } from "#/server/talks";

export const Route = createFileRoute("/present/")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(decksQuery)
			: undefined,
	head: () => pageTitle("Presentations"),
	component: DecksPage,
});

function DecksPage() {
	const { data } = useSuspenseQuery(decksQuery);
	const navigate = Route.useNavigate();
	const add = useMutation({
		mutationFn: (text: string) =>
			saveDeck({ data: { id: null, text, before: null } }),
		onSuccess: (result) => {
			if (!result.saved) throw new Error("This deck is there already.");
			return navigate({
				to: "/present/$id",
				params: { id: result.id },
				ignoreBlocker: true,
			});
		},
	});
	return (
		<>
			<PageHeader
				title="Presentations"
				lead="Talk to your slides while a panel listens. Afterwards you see what you read out, which numbers did not match, and what came across."
			/>
			{data.problems.map((p) => (
				<div key={p.path} className="pb-4">
					<ErrorNote>
						{p.path}: {p.reason}
					</ErrorNote>
				</div>
			))}
			<UnfinishedTalks finished={data.finished} />
			<Section title="Your decks">
				{data.decks.length > 0 ? (
					<ul className="divide-y border-y">
						{data.decks.map((d) => (
							<li key={d.id}>
								<Link
									to="/present/$id"
									params={{ id: d.id }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-lichen/50"
								>
									<span>
										<strong>{d.title}</strong>
										<span className="text-muted-foreground">
											, {d.slides} {d.slides === 1 ? "slide" : "slides"}
										</span>
									</span>
									<span className="text-muted-foreground">
										{d.last
											? `Last given on ${longDate(localDay(d.last))}`
											: "Not given yet"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				) : (
					<Empty>
						<p>
							There are no decks yet. Add one below, or put Markdown files into{" "}
							<code>interview-prep/presentations/</code>.
						</p>
					</Empty>
				)}
			</Section>
			<Section title="Add a deck">
				<DeckForm
					action="Save the deck"
					saving={add.isPending}
					problem={add.error}
					onSave={(text) => add.mutate(text)}
				/>
			</Section>
		</>
	);
}
