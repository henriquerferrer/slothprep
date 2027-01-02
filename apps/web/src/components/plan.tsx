import { COMPETENCIES } from "@slothprep/core/competencies";
import { longDate } from "@slothprep/core/dates";
import { STANCE_LABEL, STANCES } from "@slothprep/core/plan-labels";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import {
	Button,
	buttonClass,
	Empty,
	ErrorNote,
	Opens,
	Section,
	Tag,
	type Tone,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { problemText } from "#/lib/page";
import { planQuery, startPlan } from "#/server/plans";

const STANCE_TONE: Record<(typeof STANCES)[number], Tone> = {
	"go-deep": "good",
	gap: "gap",
	probed: "due",
	"nice-to-have": "plain",
};

/** What to work on for one company and which questions to expect. */
export function CompanyPlan({ slug }: { slug: string }) {
	const client = useQueryClient();
	const body = useRef<HTMLDivElement>(null);
	const { data } = useQuery(planQuery(slug));
	const start = useMutation({
		mutationFn: () => startPlan({ data: { id: slug } }),
		onSuccess: () => {
			// The button that had focus goes away.
			body.current?.focus();
			return client.invalidateQueries({ queryKey: planQuery(slug).queryKey });
		},
	});
	const running = data?.running ?? false;
	const failed = Boolean(data?.problem);
	const was = useRef(running);
	useEffect(() => {
		if (was.current && !running) {
			announce(failed ? "The plan could not be made" : "The plan is ready");
		}
		was.current = running;
	}, [running, failed]);
	if (!data) return null;
	const { plan, problem } = data;
	const make = (
		<Button
			variant={plan || problem ? "quiet" : "primary"}
			disabled={start.isPending}
			onClick={() => start.mutate()}
		>
			{plan || problem ? "Make the plan again" : "Make a plan"}
		</Button>
	);
	return (
		<Section
			title="Plan"
			aside={plan && !running && `Made on ${longDate(plan.madeOn)}`}
		>
			<div ref={body} tabIndex={-1} className="grid gap-6 outline-none">
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				{running && (
					<p className="border-canopy border-l-4 bg-lichen px-5 py-4">
						<strong>Making the plan.</strong> This takes a minute or two. You
						can leave this page; the plan will be here when you come back.
					</p>
				)}
				{!running && problem && (
					<div className="grid justify-items-start gap-3">
						<ErrorNote>{problem}</ErrorNote>
						{make}
					</div>
				)}
				{!running && !problem && !plan && (
					<Empty action={make}>
						<p>
							Claude reads the prep file, the job's requirements, your CV and
							your stories, and works out what to practise and which questions
							to expect.
						</p>
					</Empty>
				)}
				{plan && !running && (
					<>
						<ul className="divide-y border-y">
							{STANCES.flatMap((s) =>
								plan.topics.filter((t) => t.stance === s),
							).map((t) => (
								<li
									key={t.topic}
									className="flex flex-wrap items-start justify-between gap-x-8 gap-y-1 py-3"
								>
									<span className="min-w-0 max-w-prose">
										<strong>{t.topic}</strong>
										{t.why && (
											<span className="block text-muted-foreground">
												{t.why}
											</span>
										)}
									</span>
									<span className="max-md:order-first max-md:w-full">
										<Tag tone={STANCE_TONE[t.stance]}>
											{STANCE_LABEL[t.stance]}
										</Tag>
									</span>
								</li>
							))}
						</ul>
						<div>
							<h3 className="pb-2 font-bold text-lg">Questions to expect</h3>
							<ul className="divide-y border-y">
								{plan.questions.map((q) => (
									<Question key={q.question} slug={slug} q={q} />
								))}
							</ul>
						</div>
						<div className="flex flex-wrap items-center justify-between gap-4">
							<p className="max-w-prose text-muted-foreground">
								{plan.rejectedLines > 0 &&
									`${plan.rejectedLines} line${plan.rejectedLines === 1 ? " was" : "s were"} left out because ${plan.rejectedLines === 1 ? "it" : "they"} made a claim you took back. `}
								Written by Claude from your files. It can be wrong.
							</p>
							{!problem && make}
						</div>
					</>
				)}
			</div>
		</Section>
	);
}

type PlanQuestion = {
	question: string;
	competency: string | null;
	inferred: boolean;
	source: string | null;
	strong: string[];
	weak: string[];
	followUps: string[];
	story: { id: string; title: string } | null;
};

function Question({ slug, q }: { slug: string; q: PlanQuestion }) {
	const tests = COMPETENCIES.find((c) => c.id === q.competency)?.label;
	return (
		<li className="grid gap-2 py-4">
			<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
				<p className="min-w-0 max-w-prose">
					<strong>{q.question}</strong>{" "}
					<Tag tone={q.inferred ? "due" : "plain"}>
						{q.inferred ? "Inferred" : "Reported"}
					</Tag>
				</p>
				<Link
					to="/mock"
					search={{ company: slug, ask: q.question }}
					className={buttonClass({ variant: "quiet" })}
				>
					Practise
					<span className="sr-only">: {q.question}</span>
				</Link>
			</div>
			{tests && (
				<p className="text-muted-foreground">Tests {tests.toLowerCase()}</p>
			)}
			{q.inferred && q.source && (
				<p className="max-w-prose text-muted-foreground">
					Rests on “{q.source}”
				</p>
			)}
			{q.story && (
				<p>
					Your story for it:{" "}
					<Link
						to="/stories/$id"
						params={{ id: q.story.id }}
						className="inline-flex min-h-11 items-center underline decoration-control underline-offset-4 hover:decoration-2"
					>
						{q.story.title}
					</Link>
				</p>
			)}
			<details className="group">
				<Opens>What a good answer has</Opens>
				<div className="grid gap-x-8 gap-y-4 pt-1 pb-3 md:grid-cols-3">
					<Lines title="Strong" lines={q.strong} />
					<Lines title="Weak" lines={q.weak} />
					<Lines title="Then they ask" lines={q.followUps} ordered />
				</div>
			</details>
		</li>
	);
}

function Lines({
	title,
	lines,
	ordered,
}: {
	title: string;
	lines: string[];
	ordered?: boolean;
}) {
	if (lines.length === 0) return null;
	const List = ordered ? "ol" : "ul";
	return (
		<div>
			<h4 className="pb-1 font-semibold">{title}</h4>
			<List
				className={`grid gap-1.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}
			>
				{lines.map((l) => (
					<li key={l}>{l}</li>
				))}
			</List>
		</div>
	);
}
