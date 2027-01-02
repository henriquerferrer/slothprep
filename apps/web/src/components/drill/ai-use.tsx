import type { AiUse as Use } from "@slothprep/core/ai-drill";
import type { Files } from "@slothprep/core/attempts";
import { clock } from "@slothprep/core/dates";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Level } from "#/components/score/level";
import { Button, Empty, ErrorNote, Opens, Section } from "#/components/ui";
import { announce } from "#/lib/announce";
import { problemText } from "#/lib/page";
import { talkQuery } from "#/server/assistant";
import { attemptQuery } from "#/server/drills";
import { aiUseQuery, startUseReview } from "#/server/reviews";
import { Conversation } from "./assistant";

/** How the assistant was used: counted by the program, judged by Claude. */
export function AiUse({ id, files }: { id: string; files: Files }) {
	const client = useQueryClient();
	const body = useRef<HTMLDivElement>(null);
	const { data } = useQuery(aiUseQuery(id));
	const { data: talk } = useQuery(talkQuery(id));
	const start = useMutation({
		mutationFn: () => startUseReview({ data: { id } }),
		onSuccess: () => {
			// The button that had focus goes away.
			body.current?.focus();
			return client.invalidateQueries({ queryKey: aiUseQuery(id).queryKey });
		},
	});
	const running = data?.running ?? false;
	const failed = Boolean(data?.problem);
	const was = useRef(running);
	useEffect(() => {
		if (was.current && !running) {
			announce(failed ? "The review failed" : "The review is ready");
			// A poor review brings the drill back sooner.
			client.invalidateQueries({ queryKey: attemptQuery(id).queryKey });
		}
		was.current = running;
	}, [running, failed, client, id]);
	if (!data) return null;
	const { use, review, problem } = data;
	const button = (
		<Button
			variant={review || problem ? "quiet" : "primary"}
			disabled={start.isPending}
			onClick={() => start.mutate()}
		>
			{review || problem ? "Review it again" : "Review how I used it"}
		</Button>
	);
	return (
		<Section title="Your assistant">
			<div ref={body} tabIndex={-1} className="grid gap-6 outline-none">
				{use && use.prompts === 0 ? (
					<p>You asked it nothing this time.</p>
				) : (
					use && <Counts use={use} />
				)}
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				{running && (
					<p className="border-canopy border-l-4 bg-lichen px-5 py-4">
						<strong>Reading what you asked.</strong> This takes less than a
						minute. You can leave this page; the review will be here when you
						come back.
					</p>
				)}
				{!running && problem && <ErrorNote>{problem}</ErrorNote>}
				{!running && !problem && !review && use && use.prompts > 0 && (
					<Empty action={button}>
						<p>
							Claude reads what you asked and what you did with the answers, and
							judges whether you led, checked and used the assistant well.
						</p>
					</Empty>
				)}
				{review && !running && (
					<>
						{review.next && (
							<p className="max-w-prose text-lg">
								<strong>Next time:</strong> {review.next}
							</p>
						)}
						<ul className="divide-y border-y">
							{review.dimensions.map((d) => (
								<li key={d.id} className="grid gap-3 py-5">
									<div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
										<h3 className="font-bold text-lg">{d.label}</h3>
										<Level level={d.level} />
									</div>
									<p className="max-w-prose">{d.why || d.means}</p>
									{d.quotes.map((q) => (
										<blockquote
											key={q.text}
											className="max-w-prose border-control border-l-2 pl-3 text-muted-foreground"
										>
											“{q.text}”, question {q.prompt}
										</blockquote>
									))}
								</li>
							))}
						</ul>
					</>
				)}
				{!running && (review || (problem && use)) && (
					<div className="flex flex-wrap items-center justify-between gap-4">
						<p className="max-w-prose text-muted-foreground">
							{review &&
								"Written by Claude. It can be wrong; the numbers above are counted."}
						</p>
						{button}
					</div>
				)}
				{talk && talk.events.length > 0 && (
					<details className="group border-y">
						<Opens>What was said</Opens>
						<div className="pb-4">
							<Conversation events={talk.events} files={files} />
						</div>
					</details>
				)}
			</div>
		</Section>
	);
}

const times = (n: number) => (n === 1 ? "once" : `${n} times`);
function Counts({ use }: { use: Use }) {
	const rows = [
		[
			"Questions",
			`You asked ${times(use.prompts)}, first after ${clock(use.firstAfter ?? 0)}.`,
		],
		[
			"Changes",
			use.offered === 0
				? "It proposed none."
				: `${use.offered} proposed, ${use.taken} applied${use.taken > 0 ? `, ${use.tested} of them followed by a test run before you asked again or ended` : ""}.`,
		],
		...(use.taken > 0
			? [
					[
						"By hand",
						use.changed === 0
							? "You left the code as it was after each change you applied."
							: `You changed the code yourself after ${use.changed} of ${use.taken} applied, before you went on.`,
					],
				]
			: []),
		...(use.newLines > 0
			? [
					[
						"Lines",
						`${use.newLines} new at the end, ${use.assistantLines} of them written by the assistant.`,
					],
				]
			: []),
	];
	return (
		<dl className="divide-y border-y">
			{rows.map(([name, text]) => (
				<div
					key={name}
					className="grid gap-x-8 gap-y-1 py-3 sm:grid-cols-[10rem_1fr]"
				>
					<dt className="font-semibold">{name}</dt>
					<dd className="max-w-prose">{text}</dd>
				</div>
			))}
		</dl>
	);
}
