import { localDay, longDate } from "@slothprep/core/dates";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button, Section } from "#/components/ui";
import { announce } from "#/lib/announce";
import { useArmed } from "#/lib/armed";
import { forgetStored } from "#/lib/stored";
import {
	type TalkDraft as Draft,
	talkDraftKey,
	unfinishedTalks,
} from "#/lib/talk-draft";

/** Talks that were left in the middle, of one deck or of all. */
export function UnfinishedTalks({
	deck,
	finished,
}: {
	deck?: string;
	/** Talks that have arrived, even when this browser never heard of it. */
	finished: readonly string[];
}) {
	const [drafts, setDrafts] = useState<Draft[]>([]);
	// Only the browser knows them.
	useEffect(() => {
		const look = () => setDrafts(unfinishedTalks());
		look();
		window.addEventListener("storage", look);
		return () => window.removeEventListener("storage", look);
	}, []);
	const shown = drafts.filter(
		(d) => !finished.includes(d.run) && (deck === undefined || d.deck === deck),
	);
	if (shown.length === 0) return null;
	return (
		<Section title="Not finished">
			<ul className="divide-y border-y">
				{shown.map((d) => (
					<Row
						key={d.run}
						draft={d}
						onDelete={() => {
							forgetStored(talkDraftKey(d.run), "browser");
							setDrafts(unfinishedTalks());
							announce("The talk was deleted");
							// The button that had the focus is gone.
							document.querySelector<HTMLElement>("h1")?.focus();
						}}
					/>
				))}
			</ul>
		</Section>
	);
}

function Row({ draft: d, onDelete }: { draft: Draft; onDelete: () => void }) {
	const [asking, setAsking] = useState(false);
	const armed = useArmed(asking);
	const keep = useRef<HTMLButtonElement>(null);
	const ask = useRef<HTMLButtonElement>(null);
	const was = useRef(false);
	useEffect(() => {
		if (asking) keep.current?.focus();
		else if (was.current) ask.current?.focus();
		was.current = asking;
	}, [asking]);
	return (
		<li className="flex flex-wrap items-center gap-x-4">
			<Link
				to="/present/$id/talk"
				params={{ id: d.deck }}
				search={{ run: d.run, ...d.setup }}
				className="flex min-h-14 min-w-60 flex-1 flex-wrap items-center justify-between gap-x-6 py-3 hover:bg-lichen/50"
			>
				<span>
					<strong>{d.slides[0]?.title}</strong>, at slide {d.slide + 1} of{" "}
					{d.slides.length}
				</span>
				<span className="text-muted-foreground">
					{longDate(localDay(d.startedAt))}
				</span>
			</Link>
			{asking ? (
				<div className="flex flex-wrap gap-3 py-2">
					<Button ref={keep} variant="quiet" onClick={() => setAsking(false)}>
						Keep it
					</Button>
					<Button
						variant="plain"
						aria-disabled={!armed}
						onClick={() => {
							if (armed) onDelete();
						}}
					>
						Delete this talk
					</Button>
				</div>
			) : (
				<Button ref={ask} variant="plain" onClick={() => setAsking(true)}>
					Delete
					<span className="sr-only">: {d.slides[0]?.title}</span>
				</Button>
			)}
		</li>
	);
}
