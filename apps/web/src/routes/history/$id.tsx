import { longDate } from "@slothprep/core/dates";
import { speakingSeconds } from "@slothprep/core/measure";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Markdown } from "#/components/markdown";
import { NotFound } from "#/components/not-found";
import { AnswerNote, Scorecard } from "#/components/score/scorecard";
import { TimeRuler } from "#/components/time-ruler";
import { Empty, PageHeader, Section, Tag } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { scoreQuery } from "#/server/scores";
import { sessionQuery } from "#/server/workspace";
import { SOURCE_LABEL } from "./index";

export const Route = createFileRoute("/history/$id")({
	loader: async ({ context, params }) => {
		if (!context.connected) return undefined;
		const [session] = await Promise.all([
			context.queryClient.ensureQueryData(sessionQuery(params.id)),
			context.queryClient.ensureQueryData(scoreQuery(params.id)),
		]);
		return session;
	},
	head: ({ loaderData: s }) =>
		pageTitle(s ? `${s.company}, ${s.round.replace("-", " ")}` : "Session"),
	component: SessionPage,
});

function SessionPage() {
	const { id } = Route.useParams();
	const { data: s } = useSuspenseQuery(sessionQuery(id));
	const { data: scored } = useQuery(scoreQuery(id));
	if (!s) return <NotFound what="session" />;
	return (
		<>
			<PageHeader
				title={`${s.company === "practice" ? "Practice" : s.company}, ${s.round.replace("-", " ")}`}
				lead={`${longDate(s.date)}${s.role ? `, for ${s.role}` : ""}`}
				actions={<Tag>{SOURCE_LABEL[s.source]}</Tag>}
			/>
			<Scorecard id={id} />
			{s.turns.length === 0 && !s.notes && (
				<Empty>
					<p>Nothing is written in this session file yet.</p>
				</Empty>
			)}
			<ol className="grid gap-10">
				{s.turns.map((t, i) => (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: turns are a fixed sequence
						key={i}
						id={`answer-${i + 1}`}
						className="grid gap-4 border-t pt-5"
					>
						<h2 className="max-w-prose font-bold text-xl">{t.question}</h2>
						<p className="max-w-prose whitespace-pre-line text-lg leading-relaxed">
							{t.answer}
						</p>
						<div className="flex flex-wrap items-end justify-between gap-4">
							<TimeRuler
								className="w-full max-w-sm"
								label="Spoken length, estimated"
								seconds={speakingSeconds(t.answer)}
							/>
							<div className="flex flex-wrap gap-1.5">
								{t.competencies.map((c) => (
									<Tag key={c}>{c}</Tag>
								))}
							</div>
						</div>
						{scored?.score && !scored.stale && scored.score.answers[i] && (
							<AnswerNote answer={scored.score.answers[i]} />
						)}
					</li>
				))}
			</ol>
			{s.notes && (
				<Section title="Notes" className={s.turns.length > 0 ? "pt-10" : ""}>
					<Markdown folder="interview-prep/sessions">{s.notes}</Markdown>
				</Section>
			)}
		</>
	);
}
