import { longDate } from "@slothprep/core/dates";
import { total } from "@slothprep/core/measure";
import { isDesignDimension } from "@slothprep/core/rubric";
import type { Score } from "@slothprep/core/score";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import {
	Button,
	buttonClass,
	Empty,
	ErrorNote,
	Section,
	Tag,
	type Tone,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { problemText } from "#/lib/page";
import { scoreQuery, scoreSession } from "#/server/scores";
import { Level } from "./level";

const CALL = { hire: "Hire", "no-hire": "No hire" } as const;

/** The score of one session, or how to get one. */
export function Scorecard({ id }: { id: string }) {
	const client = useQueryClient();
	const body = useRef<HTMLDivElement>(null);
	const { data } = useQuery(scoreQuery(id));
	const start = useMutation({
		mutationFn: () => scoreSession({ data: { id } }),
		onSuccess: () => {
			// The button that had focus goes away.
			body.current?.focus();
			return client.invalidateQueries({ queryKey: ["files"] });
		},
	});
	const running = data?.running ?? false;
	const failed = Boolean(data?.problem);
	const was = useRef(running);
	useEffect(() => {
		if (was.current && !running)
			announce(failed ? "Scoring failed" : "The score is ready");
		was.current = running;
	}, [running, failed]);

	if (!data || data.answers === 0) return null;
	const { score, problem, stale } = data;
	const again = (
		<Button
			variant={score || problem ? "quiet" : "primary"}
			disabled={start.isPending}
			onClick={() => start.mutate()}
		>
			{score || problem ? "Score it again" : "Score this session"}
		</Button>
	);
	return (
		<>
			<Section title="Score">
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				<div ref={body} tabIndex={-1} className="outline-none">
					{running ? (
						<p className="border-canopy border-l-4 bg-lichen px-5 py-4">
							<strong>Scoring.</strong> This usually takes less than a minute.
							You can leave this page; the score will be here when you come
							back.
						</p>
					) : (
						<div className="grid gap-4">
							{problem && (
								<div className="grid justify-items-start gap-3">
									<ErrorNote>{problem}</ErrorNote>
									{again}
								</div>
							)}
							{!problem && stale && (
								<Empty action={again}>
									<p>This session changed after it was scored.</p>
								</Empty>
							)}
							{!problem && !score && (
								<Empty action={again}>
									<p>
										Claude reads the questions and answers and judges them like
										a hiring committee would.
									</p>
								</Empty>
							)}
							{score && (
								<Verdict score={score} scoredOn={data.scoredOn ?? ""} />
							)}
						</div>
					)}
				</div>
			</Section>
			{score && !running && (
				<Next
					score={score}
					company={data.company}
					due={data.due}
					dueNow={data.dueNow}
					progressProblem={data.progressProblem}
				/>
			)}
		</>
	);
}

function Verdict({ score, scoredOn }: { score: Score; scoredOn: string }) {
	return (
		<>
			<div className="max-w-prose">
				<p className="font-bold text-3xl">{CALL[score.call]}</p>
				<p className="text-muted-foreground first-letter:uppercase">
					{score.confidence} confidence
					{!score.verbatim &&
						", judged on content only because these may not be your exact words"}
				</p>
				{score.reason && <p className="pt-3 text-lg">{score.reason}</p>}
			</div>
			<dl className="divide-y border-y">
				{score.dimensions.map((d) => (
					<div
						key={d.id}
						className="grid gap-x-8 gap-y-2 py-4 md:grid-cols-[14rem_1fr]"
					>
						<dt className="grid content-start gap-1">
							<strong>{d.label}</strong>
							<Level level={d.level} />
						</dt>
						<dd className="grid max-w-prose gap-2">
							{d.why && <p>{d.why}</p>}
							{d.quotes.map((q) => (
								<blockquote
									key={q.text}
									className="border-control border-l-2 pl-3 text-muted-foreground"
								>
									“{q.text}”{" "}
									<a
										href={`#answer-${q.question}`}
										className="inline-flex min-h-11 items-center whitespace-nowrap px-1 text-canopy underline underline-offset-4"
									>
										Answer {q.question}
									</a>
								</blockquote>
							))}
							{d.quotes.length === 0 && (
								<p className="text-muted-foreground">
									Nothing you said was quoted for this, so weigh it with care.
								</p>
							)}
						</dd>
					</div>
				))}
			</dl>
			<p className="text-muted-foreground">
				{score.droppedQuotes > 0 &&
					`${score.droppedQuotes} quote${score.droppedQuotes === 1 ? " or sentence was" : "s or sentences were"} left out because the transcript does not back ${score.droppedQuotes === 1 ? "it" : "them"} up. `}
				Scored by Claude on {longDate(scoredOn)}. It can be wrong.
			</p>
		</>
	);
}

function Next({
	score,
	company,
	due,
	dueNow,
	progressProblem,
}: {
	score: Score;
	company: string | null;
	due: string | null;
	dueNow: boolean;
	progressProblem: string | null;
}) {
	const weakest = score.dimensions.find((d) => d.id === score.weakest);
	if (!weakest) return null;
	return (
		<Section title="Practise next">
			<div className="grid max-w-prose justify-items-start gap-3">
				<p>
					Your weakest point was <strong>{weakest.label.toLowerCase()}</strong>.{" "}
					{isDesignDimension(weakest.id)
						? "Have an answer to this in your next design:"
						: "A new question for it:"}
				</p>
				<p className="font-bold text-xl">{weakest.question}</p>
				{due && (
					<p>{dueNow ? "It is due now." : `Comes back on ${longDate(due)}.`}</p>
				)}
				{progressProblem && <ErrorNote>{progressProblem}</ErrorNote>}
				{isDesignDimension(weakest.id) ? (
					<Link
						to="/design"
						search={{ ask: weakest.question }}
						className={buttonClass()}
					>
						Choose the next problem
					</Link>
				) : (
					<Link
						to="/mock"
						search={{
							ask: weakest.question,
							...(company && { company }),
						}}
						className={buttonClass()}
					>
						Practise it now
					</Link>
				)}
			</div>
		</Section>
	);
}

const STATUS: Record<string, readonly [string, Tone]> = {
	strong: ["Strong", "good"],
	solid: ["Solid", "good"],
	thin: ["Thin", "gap"],
	missed: ["Missed the question", "gap"],
};

/** What the score says about one answer, shown below it. */
export function AnswerNote({ answer }: { answer: Score["answers"][number] }) {
	const { status, gap, quote, next, measures: m } = answer;
	const names = answer.names.length > 0 ? answer.names : (m?.names ?? []);
	const [label, tone] = (status && STATUS[status]) || [null, "plain" as Tone];
	return (
		<div className="grid max-w-prose gap-2 border-control border-l-4 bg-sunken px-5 py-4">
			{label && (
				<p>
					<Tag tone={tone}>{label}</Tag>
				</p>
			)}
			{gap && (
				<p>
					{quote && <>At “{quote}”: </>}
					{gap}
				</p>
			)}
			{next && (
				<p>
					<strong>Next time:</strong> {next}
				</p>
			)}
			{m && (
				<p className="text-muted-foreground">
					{m.words} word{m.words === 1 ? "" : "s"}, {total(m.fillers)} filler
					{total(m.fillers) === 1 ? "" : "s"}, {total(m.hedges)} hedge
					{total(m.hedges) === 1 ? "" : "s"}. I {m.i}, we {m.we}.
				</p>
			)}
			{names.length > 0 && (
				<p className="text-clay">
					You said a name to keep to yourself: {names.join(", ")}.
				</p>
			)}
		</div>
	);
}
