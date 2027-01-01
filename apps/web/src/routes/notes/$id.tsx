import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Markdown } from "#/components/markdown";
import { NotFound } from "#/components/not-found";
import { PageHeader } from "#/components/ui";
import { noteQuery } from "#/server/workspace";

export const Route = createFileRoute("/notes/$id")({
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(noteQuery(params.id))
			: undefined,
	component: NotePage,
});

function NotePage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(noteQuery(id));
	if (!data) return <NotFound what="note" />;
	return (
		<>
			<PageHeader title={data.title} />
			<Markdown>{data.body}</Markdown>
		</>
	);
}
