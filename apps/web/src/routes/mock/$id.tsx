import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { MockRoom } from "#/components/mock/room";
import { NotFound } from "#/components/not-found";
import { pageTitle } from "#/lib/page";
import { mockQuery } from "#/server/mock";

export const Route = createFileRoute("/mock/$id")({
	// Always fetched: the room goes on from what it opens with.
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.fetchQuery(mockQuery(params.id))
			: undefined,
	gcTime: 0,
	head: () => pageTitle("Mock interview"),
	component: MockPage,
});

function MockPage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(mockQuery(id));
	return data ? (
		<MockRoom
			key={id}
			opened={data.mock}
			names={data.names}
			voice={data.voice}
		/>
	) : (
		<NotFound what="interview" />
	);
}
