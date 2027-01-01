import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	Button,
	buttonClass,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
} from "#/components/ui";
import { pageTitle, problemText } from "#/lib/page";
import { namesQuery, saveNames } from "#/server/mock";

export const Route = createFileRoute("/mock/names")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(namesQuery)
			: undefined,
	head: () => pageTitle("Names you must not say"),
	component: NamesPage,
});

function NamesPage() {
	const { data } = useSuspenseQuery(namesQuery);
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const save = useMutation({
		mutationFn: (text: string) =>
			saveNames({ data: { names: text.split("\n") } }),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: ["mock"] });
			await navigate({ to: "/mock" });
		},
	});
	return (
		<>
			<PageHeader
				title="Names you must not say"
				lead="Clients, colleagues, internal projects. You get a warning when one comes up in an answer."
			/>
			<form
				className="grid max-w-2xl gap-6"
				onSubmit={(e) => {
					e.preventDefault();
					save.mutate(String(new FormData(e.currentTarget).get("names") ?? ""));
				}}
			>
				<Field label="Names" hint="One per line.">
					<textarea
						name="names"
						rows={8}
						defaultValue={data.join("\n")}
						className={inputClass}
					/>
				</Field>
				{save.error && <ErrorNote>{problemText(save.error)}</ErrorNote>}
				<div className="flex gap-3">
					<Button type="submit" disabled={save.isPending}>
						Save names
					</Button>
					<Link to="/mock" className={buttonClass({ variant: "plain" })}>
						Cancel
					</Link>
				</div>
			</form>
		</>
	);
}
