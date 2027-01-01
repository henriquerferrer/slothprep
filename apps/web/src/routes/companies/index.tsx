import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Empty, PageHeader, Section, statusTone, Tag } from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { companiesQuery } from "#/server/workspace";

export const Route = createFileRoute("/companies/")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(companiesQuery)
			: undefined,
	head: () => pageTitle("Companies"),
	component: Companies,
});

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Companies() {
	const { data } = useSuspenseQuery(companiesQuery);
	return (
		<>
			<PageHeader
				title="Companies"
				lead="Every role with a prep file, a live application or a booked interview."
			/>
			{data.companies.length === 0 ? (
				<div className="pb-10">
					<Empty>
						<p>
							Nothing is live yet. Run career-ops' interview-prep for a role,
							and its page appears here.
						</p>
					</Empty>
				</div>
			) : (
				<ul className="mb-10 divide-y border-y">
					{data.companies.map((c) => (
						<li key={c.slug}>
							<Link
								to="/companies/$slug"
								params={{ slug: c.slug }}
								className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 hover:bg-lichen/50"
							>
								<span>
									<span className="block font-bold text-lg">{c.company}</span>
									<span className="text-muted-foreground">{c.role}</span>
								</span>
								<span className="flex flex-wrap items-center gap-2">
									{c.status && (
										<Tag tone={statusTone(c.status)}>{c.status}</Tag>
									)}
									{c.rounds === null ? (
										<Tag tone="gap">No prep file</Tag>
									) : (
										<Tag>{count(c.rounds, "round")}</Tag>
									)}
									{c.sessions > 0 && <Tag>{count(c.sessions, "session")}</Tag>}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
			{data.notes.length > 0 && (
				<Section title="Your general notes">
					<ul>
						{data.notes.map((n) => (
							<li key={n.id}>
								<Link
									to="/notes/$id"
									params={{ id: n.id }}
									className="inline-flex min-h-11 items-center underline decoration-control underline-offset-4 hover:decoration-2"
								>
									{n.title}
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}
		</>
	);
}
