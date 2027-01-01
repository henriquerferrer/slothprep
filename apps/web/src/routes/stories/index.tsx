import { speakingSeconds } from "@slothprep/core/measure";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { TimeRuler } from "#/components/time-ruler";
import { Empty, PageHeader, Section, Tag } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { storiesQuery } from "#/server/workspace";

export const Route = createFileRoute("/stories/")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(storiesQuery)
			: undefined,
	head: () => pageTitle("Stories"),
	component: Stories,
});

export function storyText(s: {
	situation: string;
	task: string;
	action: string;
	result: string;
	reflection: string;
}) {
	return [s.situation, s.task, s.action, s.result, s.reflection].join(" ");
}

function Stories() {
	const { data } = useSuspenseQuery(storiesQuery);
	const gaps = data.coverage.filter((c) => c.storyIds.length === 0);

	return (
		<>
			<PageHeader
				title="Stories"
				lead="Five to ten stories you know well beat twenty you half remember."
			/>
			{data.stories.length === 0 ? (
				<Empty>
					<p>
						Your story bank is empty. Ask career-ops to add stories to{" "}
						<code>interview-prep/story-bank.md</code>, and they appear here.
					</p>
				</Empty>
			) : (
				<>
					<Section title="Your bank">
						<ul className="grid gap-x-10 gap-y-2 md:grid-cols-2">
							{data.stories.map((s) => (
								<li key={s.id} className="border-t pt-4 pb-5">
									<Link
										to="/stories/$id"
										params={{ id: s.id }}
										className="inline-flex min-h-11 items-center font-bold text-lg underline decoration-control decoration-1 underline-offset-4 hover:decoration-2 hover:decoration-canopy"
									>
										{s.title}
									</Link>
									<div className="flex flex-wrap gap-1.5 pt-1 pb-4">
										{s.tags.map((t) => (
											<Tag wrap key={t}>
												{t}
											</Tag>
										))}
									</div>
									<TimeRuler
										label="As written, spoken"
										seconds={speakingSeconds(storyText(s))}
									/>
								</li>
							))}
						</ul>
					</Section>

					<Section
						title="What they cover"
						aside={
							gaps.length > 0
								? `${gaps.length} of ${data.coverage.length} have no story`
								: "No gaps"
						}
					>
						<section
							className="relative overflow-x-auto"
							aria-label="Coverage"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region has to be reachable by keyboard
							tabIndex={0}
						>
							<table className="w-full border-collapse text-left">
								<thead>
									<tr className="align-bottom">
										<th
											scope="col"
											className="sticky left-0 bg-background py-2 pr-4 font-semibold"
										>
											Competency
										</th>
										{data.stories.map((s) => (
											<th
												key={s.id}
												scope="col"
												className="min-w-28 max-w-40 px-3 py-2 font-normal text-muted-foreground leading-tight"
											>
												{s.title}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{data.coverage.map((c) => (
										<tr key={c.id} className="h-11 border-t">
											<th
												scope="row"
												className="sticky left-0 bg-background pr-4 font-normal"
											>
												{c.label}
											</th>
											{c.storyIds.length === 0 ? (
												<td colSpan={data.stories.length} className="px-3">
													<Tag tone="gap">No story yet</Tag>
												</td>
											) : (
												data.stories.map((s) => (
													<td key={s.id} className="px-3">
														{c.storyIds.includes(s.id) && (
															<>
																<Check
																	aria-hidden
																	strokeWidth={3}
																	className="size-5 text-canopy"
																/>
																<span className="sr-only">Covered</span>
															</>
														)}
													</td>
												))
											)}
										</tr>
									))}
								</tbody>
							</table>
						</section>
					</Section>
				</>
			)}

			{data.problems.length > 0 && (
				<Section title="Not counted">
					<ul className="grid gap-2">
						{data.problems.map((p) => (
							<li key={p.line}>
								<strong>{p.title || "Untitled"}</strong> (line {p.line}):{" "}
								{p.kind === "no-action"
									? "it has no Action line, so neither career-ops nor slothprep can use it."
									: "it is a table row. Turn it into a story block to use it."}
							</li>
						))}
					</ul>
				</Section>
			)}
		</>
	);
}
