import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { DrillReview } from "#/components/drill/review";
import { DrillRoom } from "#/components/drill/room";
import { NotFound } from "#/components/not-found";
import { announce } from "#/lib/announce";
import { settleDraft } from "#/lib/draft";
import { pageTitle } from "#/lib/page";
import { attemptQuery } from "#/server/drills";

export const Route = createFileRoute("/drills/attempts/$id")({
	// Always fetched: the room keeps the code it opens with, so that has to be
	// the newest, and its clock has to start from the server's.
	loader: async ({ context, params }) => {
		await settleDraft(params.id);
		return context.queryClient.fetchQuery(attemptQuery(params.id));
	},
	// Otherwise going back shows the page as it was left while this loads.
	gcTime: 0,
	head: ({ loaderData }) => pageTitle(loaderData?.drill.title ?? "Drill"),
	component: AttemptPage,
});

function AttemptPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(attemptQuery(id));
	// The room turns into the review at the same address, so nothing else treats
	// it as the new page it is.
	const open = data ? data.attempt.finishedAt === null : null;
	const was = useRef(open);
	useEffect(() => {
		if (was.current && open === false) {
			window.scrollTo(0, 0);
			document
				.querySelector<HTMLElement>("#main h1")
				?.focus({ preventScroll: true });
			announce("The attempt is over");
		}
		was.current = open;
	}, [open]);
	if (!data) return <NotFound what="attempt" />;
	return data.attempt.finishedAt ? (
		<DrillReview key={id} {...data} />
	) : (
		<DrillRoom key={id} {...data} />
	);
}
