import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DrillReview } from "#/components/drill/review";
import { DrillRoom } from "#/components/drill/room";
import { NotFound } from "#/components/not-found";
import { attemptQuery } from "#/server/drills";

export const Route = createFileRoute("/drills/attempts/$id")({
	loader: ({ context, params }) =>
		context.queryClient.ensureQueryData(attemptQuery(params.id)),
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
