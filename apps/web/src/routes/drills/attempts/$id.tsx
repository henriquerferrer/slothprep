import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DrillReview } from "#/components/drill/review";
import { DrillRoom } from "#/components/drill/room";
import { NotFound } from "#/components/not-found";
import { settleDraft } from "#/lib/draft";
import { attemptQuery } from "#/server/drills";

export const Route = createFileRoute("/drills/attempts/$id")({
	// Always fetched: the room keeps the code it opens with, so that has to be
	// the newest, and its clock has to start from the server's.
	loader: async ({ context, params }) => {
		await settleDraft(params.id);
		await context.queryClient.fetchQuery(attemptQuery(params.id));
	},
	// Otherwise going back shows the page as it was left while this loads.
	gcTime: 0,
	component: AttemptPage,
});

function AttemptPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(attemptQuery(id));
	if (!data) return <NotFound what="attempt" />;
	return data.attempt.finishedAt ? (
		<DrillReview key={id} {...data} />
	) : (
		<DrillRoom key={id} {...data} />
	);
}
