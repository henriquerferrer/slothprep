import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Markdown } from "#/components/markdown";
import { NotFound } from "#/components/not-found";
import { PageHeader } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { noteQuery } from "#/server/workspace";

export const Route = createFileRoute("/notes/$id")({
	loader: async ({ context, params }) => {
		if (!context.connected) return;
		const note = await context.queryClient.ensureQueryData(
			noteQuery(params.id),
		);
		if (note?.company) {
			throw redirect({
				to: "/companies/$slug",
				params: { slug: note.company },
			});
		}
		return note;
	},
	head: ({ loaderData }) =>
		pageTitle(loaderData && "title" in loaderData ? loaderData.title : "Note"),
	component: NotePage,
});

function NotePage() {
	const { id } = Route.useParams();
	const { data } = useSuspenseQuery(noteQuery(id));
	if (!data || data.company !== null) return <NotFound what="note" />;
	return (
		<>
			<PageHeader title={data.title} />
			<Markdown>{data.body}</Markdown>
		</>
	);
}
