import { clock, localDay, longDate } from "@slothprep/core/dates";
import { total } from "@slothprep/core/measure";
import type { RatingName } from "@slothprep/core/schedule";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { NotFound } from "#/components/not-found";
import { TimeRuler } from "#/components/time-ruler";
import {
	Button,
	buttonClass,
	ErrorNote,
	Opens,
	PageHeader,
	Section,
	Tag,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { pageTitle, problemText } from "#/lib/page";
import { type Report, startTalkReview, talkQuery } from "#/server/talks";

export const Route = createFileRoute("/present/report/$talk")({
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(talkQuery(params.talk))
			: undefined,
	head: ({ loaderData }) =>
		pageTitle(loaderData ? `How it went: ${loaderData.title}` : "Talk"),
	component: ReportPage,
});

const HEADLINE: Record<RatingName, string> = {
	easy: "Ready to give",
	good: "Good, with something to polish",
	hard: "Not there yet",
	again: "The point did not come across",
};
const STATUS = {
	strong: "Strong answer",
	solid: "Solid answer",
	thin: "Thin answer",
	missed: "Not answered",
} as const;

const list = (items: string[]) =>
	new Intl.ListFormat("en", { type: "conjunction" }).format(items);

function ReportPage() {
	const { talk } = Route.useParams();
	const { data } = useSuspenseQuery(talkQuery(talk));
	return data ? <TalkReport talk={data} /> : <NotFound what="talk" />;
}

function TalkReport({ talk }: { talk: Report }) {
	const client = useQueryClient();
	const { delivery: d, review, running } = talk;
	const again = useMutation({
		mutationFn: () => startTalkReview({ data: { id: talk.id } }),
		onSuccess: () =>
			client.invalidateQueries({ queryKey: talkQuery(talk.id).queryKey }),
	});
	const was = useRef(running);
	useEffect(() => {
		if (was.current && !running) {
			announce(talk.problem ? "The review failed" : "The review is ready");
			void client.invalidateQueries({ queryKey: ["files"] });
		}
		was.current = running;
	}, [running, talk.problem, client]);

	const read = d.slides.flatMap((s, i) => (s.readAloud ? [i + 1] : []));
	const conflicts = d.slides.flatMap((s, i) =>
		s.conflicts.map((c) => ({ ...c, slide: i + 1 })),
	);
	const answers = talk.parts.filter((p) => p.question !== null);
	return (
		<>
			<PageHeader
				title={talk.rating ? HEADLINE[talk.rating] : "How it went"}
				lead={`${talk.title}, given on ${longDate(localDay(talk.at))}`}
				actions={
					<Link
						to="/present/$id"
						params={{ id: talk.deck }}
						className={buttonClass()}
					>
						Give it again
					</Link>
				}
			/>
			<Section title="What came across">
				<div className="grid max-w-prose gap-5">
					{running && (
						<p className="border-canopy border-l-4 bg-lichen px-5 py-4">
							<strong>The panel is talking it over.</strong> This takes a
							minute. You can leave this page; the review will be here when you
							come back.
						</p>
					)}
					{(talk.problem || again.error) && !running && (
						<ErrorNote>{talk.problem ?? problemText(again.error)}</ErrorNote>
					)}
					{!running && !review && (
						<div>
							<Button
								variant="quiet"
								disabled={again.isPending}
								onClick={() => again.mutate()}
							>
								Review this talk
							</Button>
						</div>
					)}
					{review && (
						<>
							<p className="text-lg">{review.takeaway}</p>
							{review.next && (
								<p className="text-lg">
									<strong>Next time:</strong> {review.next}
								</p>
							)}
							{review.points.length > 0 && (
								<ul className="divide-y border-y">
									{review.points.map((p) => (
										<li key={p.what} className="grid gap-1 py-4">
											<p>
												<span className="text-muted-foreground">
													Slide {p.slide}:{" "}
												</span>
												{p.what}
											</p>
											{p.quote && (
												<p className="text-muted-foreground">
													You said “{p.quote}”.
												</p>
											)}
										</li>
									))}
								</ul>
							)}
							{review.withheld > 0 && (
								<p className="text-muted-foreground">
									Something Claude wrote here was left out because it contains a
									claim you took back.
								</p>
							)}
							{talk.progressProblem && (
								<ErrorNote>{talk.progressProblem}</ErrorNote>
							)}
							{talk.due && <p>Comes back on {longDate(talk.due)}.</p>}
						</>
					)}
				</div>
			</Section>
			<Section title="What was counted">
				<div className="grid max-w-prose gap-5">
					{talk.claims.length > 0 && (
						<ErrorNote>
							You made a claim you took back: {list(talk.claims)}.
						</ErrorNote>
					)}
					{talk.names.length > 0 && (
						<ErrorNote>
							You said a name to keep to yourself: {list(talk.names)}.
						</ErrorNote>
					)}
					<TimeRuler
						label={d.spoken ? "How long it took" : "As you typed it, spoken"}
						seconds={d.seconds}
						limit={d.limit}
						tick={60}
					/>
					<dl className="divide-y border-y">
						<Row title="Read out">
							{read.length === 0
								? "You did not read any slide to them."
								: `You read ${read.length === 1 ? "slide" : "slides"} ${list(read.map(String))} out nearly word for word. The panel can read; tell them what is not there.`}
						</Row>
						<Row title="Numbers">
							{conflicts.length === 0 ? (
								"Nothing you said contradicts a slide."
							) : (
								<ul className="grid gap-2">
									{conflicts.map((c) => (
										<li key={`${c.slide}-${c.shown}-${c.said}`}>
											Slide {c.slide} shows “{c.shown}”. You said “{c.said}”.
										</li>
									))}
								</ul>
							)}
						</Row>
						{d.wordsPerMinute !== null && (
							<Row title="Pace">
								{d.wordsPerMinute} words a minute.{" "}
								{d.wordsPerMinute > 170
									? "That is fast for a room that also reads."
									: d.wordsPerMinute < 100
										? "That is slow, or there were long pauses."
										: "Easy to follow."}
							</Row>
						)}
						<Row title="Fillers">
							{total(d.fillers) === 0
								? "None."
								: list(Object.entries(d.fillers).map(([f, n]) => `${f} ${n}`))}
						</Row>
					</dl>
				</div>
			</Section>
			{answers.length > 0 && (
				<Section title="The panel's questions">
					<ol className="divide-y border-y">
						{answers.map((a, i) => {
							const judged = review?.answers[i];
							return (
								// biome-ignore lint/suspicious/noArrayIndexKey: answers never change
								<li key={i} className="grid max-w-prose gap-2 py-4">
									<p className="font-semibold">{a.question}</p>
									<p className="whitespace-pre-line">
										{a.text || "You gave no answer."}
									</p>
									{judged?.status && (
										<p>
											<Tag
												tone={
													judged.status === "missed"
														? "gap"
														: judged.status === "thin"
															? "due"
															: "good"
												}
											>
												{STATUS[judged.status]}
											</Tag>{" "}
											{judged.gap}
										</p>
									)}
								</li>
							);
						})}
					</ol>
				</Section>
			)}
			<Section title="Slide by slide">
				<ol className="divide-y border-y">
					{d.slides.map((s, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a slide is its place
						<li key={i}>
							<details className="group">
								<Opens>
									<span className="tabular w-6 text-muted-foreground">
										{i + 1}
									</span>
									<span className="min-w-0 flex-1">{s.title}</span>
									{s.skipped && <Tag>Passed over</Tag>}
									{s.readAloud && <Tag tone="due">Read out</Tag>}
									{s.conflicts.length > 0 && <Tag tone="gap">Numbers</Tag>}
									<span className="tabular font-normal text-muted-foreground">
										{clock(s.seconds)}
									</span>
								</Opens>
								<div className="grid max-w-prose gap-3 pb-5 pl-8">
									<p className="whitespace-pre-line">
										{talk.parts
											.filter((p) => p.slide === i && p.question === null)
											.map((p) => p.text)
											.filter(Boolean)
											.join("\n\n") || "You said nothing to this slide."}
									</p>
									{s.unsaid.length > 0 && !s.skipped && (
										<p className="text-muted-foreground">
											On the slide, but not said: {list(s.unsaid)}.
										</p>
									)}
								</div>
							</details>
						</li>
					))}
				</ol>
			</Section>
			<p className="pb-10 text-muted-foreground">
				{review && "The review was written by Claude. It can be wrong. "}
				Time, numbers and what was read out are counted from what the microphone
				or you wrote down.
			</p>
		</>
	);
}

function Row({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[8rem_1fr]">
			<dt className="font-semibold">{title}</dt>
			<dd className="min-w-0">{children}</dd>
		</div>
	);
}
