import { clock, localDay, longDate } from "@slothprep/core/dates";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { NotFound } from "#/components/not-found";
import { DeckForm } from "#/components/present/deck-form";
import { SlideView } from "#/components/present/slide";
import {
	Button,
	Choices,
	ErrorNote,
	Field,
	inputClass,
	Opens,
	PageHeader,
	Section,
} from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { deckQuery, type PageDeck, saveDeck } from "#/server/talks";

export const Route = createFileRoute("/present/$id/")({
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(deckQuery(params.id))
			: undefined,
	head: ({ loaderData }) => pageTitle(loaderData?.title ?? "Presentation"),
	component: DeckPage,
});

function DeckPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(deckQuery(id));
	return data && data.slides.length > 0 ? (
		<Deck key={id} deck={data} />
	) : (
		<NotFound what="deck" />
	);
}

const COUNTS = [
	["0", "None"],
	["1", "One"],
	["2", "Two"],
	["3", "Three"],
] as const;

function Deck({ deck }: { deck: PageDeck }) {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const [editing, setEditing] = useState(false);
	const save = useMutation({
		mutationFn: (text: string) =>
			saveDeck({ data: { id: deck.id, text, before: deck.text } }),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: ["files"] });
			setEditing(false);
		},
	});
	const n = deck.slides.length;
	return (
		<>
			<PageHeader
				title={deck.title}
				lead={`${n} ${n === 1 ? "slide" : "slides"}`}
			/>
			<Section title="Give the talk">
				<form
					className="grid max-w-2xl gap-6"
					onSubmit={(e) => {
						e.preventDefault();
						const form = new FormData(e.currentTarget);
						void navigate({
							to: "/present/$id/talk",
							params: { id: deck.id },
							search: {
								run: crypto.randomUUID(),
								minutes: Number(form.get("minutes")),
								during: Number(form.get("during")),
								after: Number(form.get("after")),
								audience: String(form.get("audience")).trim(),
							},
						});
					}}
				>
					<Field label="Minutes you have">
						<input
							type="number"
							name="minutes"
							min={1}
							max={180}
							required
							defaultValue={Math.max(5, Math.min(30, n * 2))}
							className={`${inputClass} max-w-40`}
						/>
					</Field>
					<Field
						label="Who is on the panel?"
						hint="Optional, for example: two engineers and a product manager."
					>
						<input name="audience" maxLength={500} className={inputClass} />
					</Field>
					{n > 1 && (
						<Choices
							label="Questions in the middle of it"
							name="during"
							options={COUNTS.filter(([c]) => Number(c) < n)}
							defaultValue={n > 2 ? "2" : "1"}
						/>
					)}
					<Choices
						label="Questions at the end"
						name="after"
						options={COUNTS}
						defaultValue="2"
					/>
					{deck.problem && <ErrorNote>{deck.problem}</ErrorNote>}
					<div>
						<Button type="submit" disabled={deck.problem !== null}>
							Go to the first slide
						</Button>
					</div>
				</form>
			</Section>
			{deck.talks.length > 0 && (
				<Section title="Talks you gave">
					<ul className="divide-y border-y">
						{deck.talks.map((t) => (
							<li key={t.id}>
								<Link
									to="/present/report/$talk"
									params={{ talk: t.id }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-lichen/50"
								>
									<strong>{longDate(localDay(t.at))}</strong>
									<span className="tabular text-muted-foreground">
										{clock(t.seconds)} of {clock(t.limit)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}
			<Section
				title="Slides"
				aside={
					!editing && (
						<Button variant="quiet" onClick={() => setEditing(true)}>
							Edit the text
						</Button>
					)
				}
			>
				{editing ? (
					<DeckForm
						initial={deck.text}
						action="Save the changes"
						saving={save.isPending}
						problem={save.error}
						onSave={(text) => save.mutate(text)}
					>
						<Button variant="quiet" onClick={() => setEditing(false)}>
							Leave it as it was
						</Button>
					</DeckForm>
				) : (
					<ol className="divide-y border-y">
						{deck.slides.map((s, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a slide is its place
							<li key={i}>
								<details className="group">
									<Opens>
										<span className="tabular w-6 text-muted-foreground">
											{i + 1}
										</span>
										{s.title}
									</Opens>
									<div className="pb-6">
										<SlideView slide={s} />
										{s.notes && (
											<p className="max-w-prose whitespace-pre-line pt-4 text-muted-foreground">
												{s.notes}
											</p>
										)}
									</div>
								</details>
							</li>
						))}
					</ol>
				)}
			</Section>
		</>
	);
}
