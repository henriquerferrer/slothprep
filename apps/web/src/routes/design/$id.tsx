import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DesignRoom } from "#/components/design/room";
import { NotFound } from "#/components/not-found";
import { pageTitle } from "#/lib/page";
import { designQuery } from "#/server/design";

export const Route = createFileRoute("/design/$id")({
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.fetchQuery(designQuery(params.id))
			: undefined,
	head: ({ loaderData }) =>
		pageTitle(loaderData?.problem.title ?? "System design"),
	component: DesignPage,
});

function DesignPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(designQuery(id));
	return data ? (
		<DesignRoom key={id} design={data} />
	) : (
		<NotFound what="design" />
	);
}
