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
import { UnfinishedTalks } from "#/components/present/unfinished";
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
	return <Deck key={id} id={id} />;
}

function Deck({ id }: { id: string }) {
	const { data } = useSuspenseQuery(deckQuery(id));
	// The deck as it was opened for editing, whatever happens to the file.
	const [opened, setOpened] = useState<PageDeck | null>(null);
	const deck = data && data.slides.length > 0 ? data : opened;
	return deck ? (
		<DeckView deck={deck} opened={opened} setOpened={setOpened} />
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

function DeckView({
	deck,
	opened,
	setOpened,
}: {
	deck: PageDeck;
	opened: PageDeck | null;
	setOpened: (deck: PageDeck | null) => void;
}) {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const save = useMutation({
		mutationFn: (edit: { text: string; before: string | null }) =>
			saveDeck({ data: { id: deck.id, ...edit } }),
		onSuccess: async (result) => {
			if (!result.saved) return;
			await client.invalidateQueries({ queryKey: ["files"] });
			setOpened(null);
		},
	});
	// Set when another program changed the file since it was opened.
	const conflict = save.data?.saved === false ? save.data : null;
	const edit = (from: PageDeck | null) => {
		save.reset();
		setOpened(from);
	};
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
			<UnfinishedTalks deck={deck.id} finished={deck.talks.map((t) => t.id)} />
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
					!opened && (
						<Button variant="quiet" onClick={() => edit(deck)}>
							Edit the text
						</Button>
					)
				}
			>
				{opened ? (
					<DeckForm
						initial={opened.text}
						action={conflict ? "Replace it with mine" : "Save the changes"}
						saving={save.isPending}
						problem={save.error}
						note={conflict && <Changed now={conflict.now} />}
						onSave={(text) =>
							save.mutate({
								text,
								before: conflict ? conflict.now : opened.text,
							})
						}
					>
						<Button variant="quiet" onClick={() => edit(null)}>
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

/** What saving would replace. */
function Changed({ now }: { now: string | null }) {
	return (
		<div className="grid gap-3">
			<ErrorNote>
				{now === null
					? "Another program deleted this file since you opened it. Nothing was saved yet."
					: "This deck changed in another program since you opened it. Nothing was saved yet."}
			</ErrorNote>
			{now !== null && (
				<details className="group border-y">
					<Opens>The file as it is now</Opens>
					<pre className="whitespace-pre-wrap break-words pb-4 font-mono text-sm">
						{now}
					</pre>
				</details>
			)}
		</div>
	);
}
