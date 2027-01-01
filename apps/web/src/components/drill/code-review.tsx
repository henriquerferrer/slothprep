import type { CodeReview as Review } from "@slothprep/core/code-review";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Level } from "#/components/score/level";
import { Button, Empty, ErrorNote, Section } from "#/components/ui";
import { announce } from "#/lib/announce";
import { problemText } from "#/lib/page";
import { attemptQuery } from "#/server/drills";
import { reviewQuery, startReview } from "#/server/reviews";

type Place = Review["dimensions"][number]["places"][number];

/** What a colleague would say about the code, next to the lines it is about. */
export function CodeReview({ id }: { id: string }) {
	const client = useQueryClient();
	const body = useRef<HTMLDivElement>(null);
	const { data } = useQuery(reviewQuery(id));
	const start = useMutation({
		mutationFn: () => startReview({ data: { id } }),
		onSuccess: () => {
			// The button that had focus goes away.
			body.current?.focus();
			return client.invalidateQueries({ queryKey: reviewQuery(id).queryKey });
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
	// Nothing was written or run, so there is nothing to say about it.
	if (!data || (!data.written && !data.review)) return null;
	const { review, problem } = data;
	const button = (
		<Button
			variant={review || problem ? "quiet" : "primary"}
			disabled={start.isPending}
			onClick={() => start.mutate()}
		>
			{review || problem ? "Review it again" : "Review my code"}
		</Button>
	);
	return (
		<Section title="Review">
			<div ref={body} tabIndex={-1} className="grid gap-6 outline-none">
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				{running && (
					<p className="border-canopy border-l-4 bg-lichen px-5 py-4">
						<strong>Reading your code.</strong> This takes a minute or two. You
						can leave this page; the review will be here when you come back.
					</p>
				)}
				{!running && problem && <ErrorNote>{problem}</ErrorNote>}
				{!running && !problem && !review && (
					<Empty action={button}>
						<p>
							Claude reads your code the way a colleague would and points at the
							lines it means. It does not write code for you.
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
									{d.places.map((p) => (
										<Lines
											key={`${p.file}-${p.from}-${p.to}`}
											about={d.label}
											place={p}
										/>
									))}
								</li>
							))}
						</ul>
					</>
				)}
				{!running && (review || problem) && (
					<div className="flex flex-wrap items-center justify-between gap-4">
						<p className="max-w-prose text-muted-foreground">
							{review &&
								"Written by Claude. It can be wrong; the tests are not."}
						</p>
						{button}
					</div>
				)}
			</div>
		</Section>
	);
}

function Lines({
	about,
	place: { file, from, to, code },
}: {
	about: string;
	place: Place;
}) {
	const where =
		from === to ? `${file}, line ${from}` : `${file}, lines ${from} to ${to}`;
	return (
		<figure className="min-w-0">
			<figcaption className="pb-1 text-muted-foreground text-sm">
				{where}
			</figcaption>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				aria-label={`${about}: ${where}`}
				className="relative overflow-x-auto rounded-lg border bg-surface py-2 font-mono text-sm leading-relaxed"
			>
				{code.split("\n").map((line, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: lines have no other identity and never move
					<div key={i} className="flex w-max min-w-full pr-4">
						<span
							aria-hidden
							className="w-12 shrink-0 select-none pr-3 text-right text-muted-foreground"
						>
							{from + i}
						</span>
						<code className="whitespace-pre">{line || " "}</code>
					</div>
				))}
			</section>
		</figure>
	);
}
