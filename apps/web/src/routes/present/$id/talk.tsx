import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { NotFound } from "#/components/not-found";
import { TalkRoom } from "#/components/present/room";
import { pageTitle } from "#/lib/page";
import { forgetStored } from "#/lib/stored";
import {
	type TalkDraft,
	talkDraftKey,
	unfinishedTalks,
} from "#/lib/talk-draft";
import { deckQuery } from "#/server/talks";
import { voiceQuery } from "#/server/voice";

const Count = z.number().int().min(0).max(3).catch(0);

export const Route = createFileRoute("/present/$id/talk")({
	validateSearch: z.object({
		/** Names this talk, so a reload goes on with it. */
		run: z.uuid().optional().catch(undefined),
		minutes: z.number().min(1).max(180).catch(15),
		during: Count,
		after: Count,
		audience: z.string().max(500).catch(""),
	}),
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(deckQuery(params.id))
			: undefined,
	head: ({ loaderData }) => pageTitle(loaderData?.title ?? "Presentation"),
	component: TalkPage,
});

function TalkPage() {
	const { id } = Route.useParams();
	const { run, ...setup } = Route.useSearch();
	const { data } = useSuspenseQuery(deckQuery(id));
	if (!run) return <NotFound what="talk" />;
	if (data?.talks.some((t) => t.id === run)) return <Over run={run} />;
	return data && data.slides.length > 0 ? (
		<TalkRoom key={run} run={run} deck={data} setup={setup} />
	) : (
		<WithoutDeck key={run} run={run} />
	);
}

/** Gone back to after it was over, it is not given once more. */
function Over({ run }: { run: string }) {
	useEffect(() => forgetStored(talkDraftKey(run), "browser"), [run]);
	return <Navigate to="/present/report/$talk" params={{ talk: run }} replace />;
}

/** The deck is gone, but a talk that was begun has its own slides. */
function WithoutDeck({ run }: { run: string }) {
	const { data: voice } = useQuery(voiceQuery);
	const [draft, setDraft] = useState<TalkDraft | null | undefined>();
	useEffect(
		() => setDraft(unfinishedTalks().find((t) => t.run === run) ?? null),
		[run],
	);
	if (draft === null) return <NotFound what="talk" />;
	if (!draft || !voice) return null;
	return (
		<TalkRoom
			run={run}
			deck={{ id: draft.deck, slides: draft.slides, voice: voice.installed }}
			setup={draft.setup}
		/>
	);
}
