import { longDate } from "@slothprep/core/dates";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { BankList } from "#/components/bank-list";
import { Markdown } from "#/components/markdown";
import { NotFound } from "#/components/not-found";
import { CompanyPlan } from "#/components/plan";
import { PractiseFor } from "#/components/practise-for";
import { Empty, PageHeader, Section, statusTone, Tag } from "#/components/ui";
import { pageTitle, sentence } from "#/lib/page";
import { planQuery } from "#/server/plans";
import { companyQuery } from "#/server/workspace";

export const Route = createFileRoute("/companies/$slug")({
	loader: ({ context, params }) =>
		context.connected
			? Promise.all([
					context.queryClient.ensureQueryData(companyQuery(params.slug)),
					context.queryClient.ensureQueryData(planQuery(params.slug)),
				]).then(([company]) => company)
			: undefined,
	head: ({ loaderData }) => pageTitle(loaderData?.company ?? "Company"),
	component: CompanyPage,
});

// Shown above in their own form, so not repeated as raw sections.
const SHOWN = /^(process overview|audience map|technical prep checklist)/i;

const link =
	"inline-flex min-h-11 items-center underline decoration-control underline-offset-4 hover:decoration-2";

function CompanyPage() {
	const { slug } = Route.useParams();
	const { data: c } = useSuspenseQuery(companyQuery(slug));
	if (!c) return <NotFound what="company page" />;
	const rest = c.prep?.sections.filter((s) => !SHOWN.test(s.title) && s.body);

	return (
		<>
			<PageHeader
				title={c.company}
				lead={c.role}
				actions={
					<>
						{c.status && <Tag tone={statusTone(c.status)}>{c.status}</Tag>}
						{c.report?.score && <Tag>Rated {c.report.score} of 5</Tag>}
					</>
				}
			/>

			{c.interviews.length > 0 && (
				<Section title="Interviews">
					<ul className="divide-y border-y">
						{c.interviews.map((i) => (
							<li
								key={`${i.round}-${i.when}`}
								className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
							>
								<span className="min-w-0">
									<strong>{i.round || "Interview"}</strong>
									{i.notes && <span className="block">{i.notes}</span>}
								</span>
								<span className="flex flex-wrap items-center gap-3 text-muted-foreground">
									{i.at ? longDate(i.at) : i.when || "No date yet"}
									{i.status && <Tag>{i.status}</Tag>}
								</span>
								{i.open && (
									<div className="w-full pt-1">
										<PractiseFor
											text={`${i.round}. ${i.notes}`}
											slug={slug}
											name={i.round || "this interview"}
										/>
									</div>
								)}
							</li>
						))}
					</ul>
				</Section>
			)}

			{(c.prep || c.plan.length > 0) && <CompanyPlan slug={slug} />}

			{!c.prep && (
				<div className="pb-10">
					<Empty>
						<p>
							There is no prep file for this role. In your career-ops folder,
							ask Claude Code to run interview-prep for {c.company}.
						</p>
					</Empty>
				</div>
			)}

			{c.prep &&
				(Object.keys(c.prep.process).length > 0 || c.prep.processNotes) && (
					<Section title="Process">
						<dl className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
							{Object.entries(c.prep.process).map(([k, v]) => (
								<div key={k}>
									<dt className="text-muted-foreground">{k}</dt>
									<dd>{v}</dd>
								</div>
							))}
						</dl>
						{c.prep.processNotes && (
							<div className="pt-4">
								<Markdown>{c.prep.processNotes}</Markdown>
							</div>
						)}
					</Section>
				)}

			{c.prep && c.prep.rounds.length > 0 && (
				<Section title="Rounds">
					<ol className="grid gap-8">
						{c.prep.rounds.map((r) => (
							<li
								key={r.number}
								className="grid gap-x-8 gap-y-2 border-t pt-4 md:grid-cols-[13rem_1fr]"
							>
								<div>
									<h3 className="font-bold text-lg">
										{r.number}. {r.title}
									</h3>
									<p className="text-muted-foreground">{r.duration}</p>
								</div>
								<div className="max-w-prose">
									{r.evaluates && <p>They look for {sentence(r.evaluates)}</p>}
									{r.questions.length > 0 && (
										<ul className="grid gap-3 py-3">
											{r.questions.map((q) => (
												<li key={q.text}>
													{q.text}{" "}
													<Tag wrap tone={q.inferred ? "due" : "plain"}>
														{q.source ?? "no source"}
													</Tag>
												</li>
											))}
										</ul>
									)}
									{r.prepare && (
										<p className="pb-3 text-muted-foreground">
											Prepare: {r.prepare}
										</p>
									)}
									<PractiseFor
										text={`${r.title}. ${r.evaluates ?? ""}`}
										slug={slug}
										name={r.title}
									/>
								</div>
							</li>
						))}
					</ol>
				</Section>
			)}

			{c.asked.length > 0 && (
				<Section title="Asked before">
					<BankList questions={c.asked.map((q) => ({ ...q, slug }))} />
				</Section>
			)}

			{c.prep && c.prep.checklist.length > 0 && (
				<Section title="Topics">
					<ul className="divide-y border-y">
						{c.prep.checklist.map((t) => (
							<li
								key={t.topic}
								className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
							>
								<span className="font-semibold">{t.topic}</span>
								<span className="text-muted-foreground">
									{t.why} {t.done && <Tag tone="good">Covered</Tag>}
								</span>
							</li>
						))}
					</ul>
				</Section>
			)}

			{c.plan.length > 0 && (
				<Section title="Which story for which requirement">
					<ul className="divide-y border-y">
						{c.plan.map((p) => (
							<li
								key={p.requirement}
								className="flex flex-wrap items-center justify-between gap-x-6 py-2"
							>
								<span>{p.requirement}</span>
								{p.storyId ? (
									<Link
										to="/stories/$id"
										params={{ id: p.storyId }}
										className={link}
									>
										{p.story}
									</Link>
								) : (
									<span className="flex items-center gap-2">
										{p.story} <Tag tone="gap">Not in your bank</Tag>
									</span>
								)}
							</li>
						))}
					</ul>
				</Section>
			)}

			{c.sessions.length > 0 && (
				<Section title="Sessions">
					<ul>
						{c.sessions.map((s) => (
							<li key={s.id}>
								<Link to="/history/$id" params={{ id: s.id }} className={link}>
									{s.round.replace("-", " ")}, {longDate(s.date)}
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}

			{(c.report || (rest && rest.length > 0)) && (
				<Section title="Source files">
					<div className="divide-y border-y">
						{rest?.map((s) => (
							<Fold key={s.title} title={s.title} body={s.body} />
						))}
						{c.report?.sections
							.filter((s) => s.body)
							.map((s) => (
								<Fold
									key={s.title}
									title={`Report: ${s.title}`}
									body={s.body}
									folder="reports"
								/>
							))}
					</div>
				</Section>
			)}
		</>
	);
}

function Fold({
	title,
	body,
	folder,
}: {
	title: string;
	body: string;
	folder?: string;
}) {
	return (
		<details className="group">
			<summary className="flex min-h-12 cursor-pointer items-center justify-between gap-4 py-2 font-semibold hover:bg-lichen/50">
				{title}
				<ChevronDown
					aria-hidden
					className="size-5 shrink-0 text-canopy transition-transform group-open:rotate-180"
				/>
			</summary>
			<div className="pb-6">
				<Markdown folder={folder}>{body}</Markdown>
			</div>
		</details>
	);
}
