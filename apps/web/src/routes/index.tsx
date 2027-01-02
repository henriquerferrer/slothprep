import { longDate } from "@slothprep/core/dates";
import { isDesignDimension } from "@slothprep/core/rubric";
import type { DueItem } from "@slothprep/core/schedule";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	buttonClass,
	Empty,
	ErrorNote,
	PageHeader,
	Section,
	Tag,
} from "#/components/ui";
import { midSentence, pageTitle, sentence } from "#/lib/page";
import { todayQuery } from "#/server/workspace";

export const Route = createFileRoute("/")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(todayQuery)
			: undefined,
	head: () => pageTitle("Today"),
	component: Today,
});

export function whenLabel(days: number) {
	if (days === 0) return "Today";
	if (days === 1) return "Tomorrow";
	return `In ${days} days`;
}

function DueLink({ item }: { item: DueItem }) {
	const className =
		"flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-lichen/50";
	const id = item.key.slice(item.key.indexOf(":") + 1);
	const ofDesign = item.kind === "question" && isDesignDimension(id);
	const body = (
		<>
			<span>
				<strong>{item.title}</strong>
				<span className="text-muted-foreground">
					, {ofDesign ? KIND_LABEL.design : KIND_LABEL[item.kind]}
				</span>
			</span>
			<span className="text-muted-foreground">Due {longDate(item.due)}</span>
		</>
	);
	return item.kind === "drill" || item.kind === "assisted" ? (
		<Link
			to="/drills/$id"
			params={{ id }}
			search={item.kind === "assisted" ? { with: "assistant" } : {}}
			className={className}
		>
			{body}
		</Link>
	) : ofDesign ? (
		<Link
			to="/design"
			search={{ ask: item.title.slice(0, 1000) }}
			className={className}
		>
			{body}
		</Link>
	) : item.kind === "question" ? (
		<Link to="/mock" search={{ ask: item.title }} className={className}>
			{body}
		</Link>
	) : item.kind === "story" ? (
		<Link to="/rehearse" search={{ story: id }} className={className}>
			{body}
		</Link>
	) : item.kind === "talk" ? (
		<Link to="/present/$id" params={{ id }} className={className}>
			{body}
		</Link>
	) : item.kind === "design" ? (
		<Link to="/design" search={{ problem: id }} className={className}>
			{body}
		</Link>
	) : (
		<Link to="/drills/problems" search={{ again: id }} className={className}>
			{body}
		</Link>
	);
}

const KIND_LABEL: Record<DueItem["kind"], string> = {
	drill: "drill",
	assisted: "drill with an assistant",
	problem: "problem",
	story: "story",
	question: "question",
	design: "system design",
	talk: "presentation",
	mock: "mock interview",
};

function Today() {
	const { data } = useSuspenseQuery(todayQuery);
	const [next, ...later] = data.upcoming;

	return (
		<>
			<PageHeader
				title={
					next
						? [next.company, midSentence(next.round)].filter(Boolean).join(", ")
						: "No interview is booked"
				}
				lead={
					next ? (
						<>
							{next.at && next.inDays !== null
								? `${whenLabel(next.inDays)}, on ${longDate(next.at)}.`
								: `${next.when ? sentence(next.when) : "No date yet."} Write the date as 2027-03-04 15:00 to have it counted down.`}{" "}
							{next.notes && sentence(next.notes)}
						</>
					) : (
						"Practise the basics until one is. Interviews appear here from data/active-interviews.md."
					)
				}
				actions={
					next && (
						<>
							{!next.hasPrep && <Tag tone="gap">No prep file</Tag>}
							<Link
								to="/companies/$slug"
								params={{ slug: next.slug }}
								className={buttonClass()}
							>
								Open {next.company}
								{next.hasPrep && " prep"}
							</Link>
						</>
					)
				}
			/>

			<Section title="Practise today">
				{data.progressProblem && (
					<div className="pb-4">
						<ErrorNote>{data.progressProblem}</ErrorNote>
					</div>
				)}
				{data.due === null ? null : data.due.length > 0 ? (
					<ul className="divide-y border-y">
						{data.due.map((i) => (
							<li key={i.key}>
								<DueLink item={i} />
							</li>
						))}
					</ul>
				) : (
					<Empty
						action={
							data.fresh && (
								<Link
									to="/drills/$id"
									params={{ id: data.fresh.id }}
									className={buttonClass({ variant: "quiet" })}
								>
									Open {data.fresh.title}
								</Link>
							)
						}
					>
						<p>
							Nothing is due
							{data.nextDue && ` until ${longDate(data.nextDue)}`}.
							{data.fresh && " Try a drill you have not done yet."}
						</p>
					</Empty>
				)}
			</Section>

			{data.readiness && (
				<Section title="Are you ready?">
					<ul className="divide-y border-y">
						{data.readiness.map((c) => (
							<li
								key={c.id}
								className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3"
							>
								<span>{c.label}</span>
								{c.state === "unmeasured" ? (
									<span className="text-muted-foreground">
										Not measured yet
									</span>
								) : (
									<Tag tone={c.state === "met" ? "good" : "plain"}>
										{c.state === "met" ? "Yes" : `${c.have} of ${c.need}`}
									</Tag>
								)}
							</li>
						))}
					</ul>
				</Section>
			)}

			{later.length > 0 && (
				<Section title="Later interviews">
					<ul className="divide-y border-y">
						{later.map((i) => (
							<li key={`${i.slug}-${i.round}-${i.when}`}>
								<Link
									to="/companies/$slug"
									params={{ slug: i.slug }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-lichen/50"
								>
									<span>
										<strong>{i.company}</strong>
										{i.round && `, ${midSentence(i.round)}`}
									</span>
									<span className="flex items-center gap-3 text-muted-foreground">
										{!i.hasPrep && <Tag tone="gap">No prep file</Tag>}
										{i.at ? longDate(i.at) : i.when || "No date yet"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}

			<Section
				title="Stories you are missing"
				aside={`${data.storyCount} in your bank`}
			>
				{data.gaps.length > 0 ? (
					<Empty
						action={
							<Link to="/stories" className={buttonClass({ variant: "quiet" })}>
								Open stories
							</Link>
						}
					>
						<p>
							No story covers{" "}
							{new Intl.ListFormat("en", { type: "disjunction" }).format(
								data.gaps.map((g) => g.label.toLowerCase()),
							)}
							.
						</p>
					</Empty>
				) : (
					<p>Every competency has at least one story.</p>
				)}
			</Section>

			{data.recent.length > 0 && (
				<Section title="Last sessions">
					<ul className="divide-y border-y">
						{data.recent.map((s) => (
							<li key={s.id}>
								<Link
									to="/history/$id"
									params={{ id: s.id }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-3 hover:bg-lichen/50"
								>
									<span>
										{s.company === "practice" ? "Practice" : s.company},{" "}
										{s.round.replace("-", " ")}
									</span>
									<span className="text-muted-foreground">
										{longDate(s.date)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}
			{data.unreadable.length > 0 && (
				<Section title="Files slothprep could not read">
					<ul className="grid gap-2">
						{data.unreadable.map((p) => (
							<li key={p.path}>
								<code>{p.path}</code>: {p.reason}
							</li>
						))}
					</ul>
				</Section>
			)}
		</>
	);
}
