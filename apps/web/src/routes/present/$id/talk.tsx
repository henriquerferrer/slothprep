import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { NotFound } from "#/components/not-found";
import { TalkRoom } from "#/components/present/room";
import { pageTitle } from "#/lib/page";
import { deckQuery } from "#/server/talks";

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
	return data && data.slides.length > 0 && run ? (
		<TalkRoom key={run} run={run} deck={data} setup={setup} />
	) : (
		<NotFound what="talk" />
	);
}
