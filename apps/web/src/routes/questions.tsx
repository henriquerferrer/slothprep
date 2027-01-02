import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { BankList } from "#/components/bank-list";
import { Empty, ErrorNote, PageHeader, Section } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { bankQuery } from "#/server/workspace";

export const Route = createFileRoute("/questions")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(bankQuery)
			: undefined,
	head: () => pageTitle("Questions you were asked"),
	component: QuestionsPage,
});

function QuestionsPage() {
	const { data } = useSuspenseQuery(bankQuery);
	const headings = [...new Set(data.questions.map((q) => q.heading))];
	return (
		<>
			<PageHeader
				title="Questions you were asked"
				lead="From your question bank file, what went worst first. A score changes the mark of a question when it was asked again."
			/>
			{data.problem && <ErrorNote>{data.problem}</ErrorNote>}
			{!data.problem && data.questions.length === 0 && (
				<Empty>
					<p>
						There are none yet. Import the transcript of a real interview, or
						ask career-ops for a debrief, and its questions appear here.
					</p>
				</Empty>
			)}
			{headings.map((h) => (
				<Section key={h} title={h || "Any company"}>
					<BankList questions={data.questions.filter((q) => q.heading === h)} />
				</Section>
			))}
		</>
	);
}
