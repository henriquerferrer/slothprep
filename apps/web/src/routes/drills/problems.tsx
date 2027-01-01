import { longDate } from "@slothprep/core/dates";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
	Button,
	buttonClass,
	Choices,
	Empty,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
	Section,
	Tag,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { pageTitle, problemText } from "#/lib/page";
import {
	logProblem,
	type ProblemInput,
	ProblemSchema,
	problemsQuery,
} from "#/server/problems";

export const Route = createFileRoute("/drills/problems")({
	validateSearch: z.object({ again: z.string().optional().catch(undefined) }),
	loader: ({ context }) => context.queryClient.ensureQueryData(problemsQuery),
	head: () => pageTitle("Problems"),
	component: ProblemsPage,
});

const newRef = () =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const savedText = ({ title, due }: { title: string; due: string | null }) =>
	`Saved ${title}.${due ? ` It comes back on ${longDate(due)}.` : ""}`;

const RATING = { again: "Not yet", hard: "Hard", good: "Good", easy: "Easy" };

function ProblemsPage() {
	const { again } = Route.useSearch();
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const { data } = useSuspenseQuery(problemsQuery);
	// Once the form is open it stays, so what was typed does too.
	const [usable] = useState(data.problems !== null);
	const problems = data.problems ?? [];
	const chosen = problems.find((p) => p.id === again);
	const [ref, setRef] = useState(newRef);
	const name = useRef<HTMLInputElement>(null);
	const save = useMutation({
		mutationFn: (input: ProblemInput) => {
			const checked = ProblemSchema.safeParse(input);
			if (!checked.success) {
				throw new Error(
					checked.error.issues[0]?.path[0] === "url"
						? "The link must start with http:// or https://."
						: "Fill in the name, the minutes and how it went.",
				);
			}
			return logProblem({ data: checked.data });
		},
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: ["drills"] });
			await client.invalidateQueries({ queryKey: ["files"] });
			setRef(newRef());
			await navigate({ search: {} });
		},
	});

	const saved = save.data;
	const note = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		if (!saved) return;
		name.current?.focus();
		note.current?.scrollIntoView({ block: "nearest" });
		announce(savedText(saved));
	}, [saved]);

	if (!usable && data.problems === null) {
		return (
			<>
				<PageHeader title="Problems" />
				<ErrorNote>{data.problem}</ErrorNote>
			</>
		);
	}
	return (
		<>
			<PageHeader
				title="Problems"
				lead="Log what you solved on another site. Give each one 25 minutes at most; what was hard comes back sooner."
			/>
			{data.problem && (
				<div className="pb-6">
					<ErrorNote>{data.problem}</ErrorNote>
				</div>
			)}
			<form
				// A new form for a new result. A result that failed to save stays.
				key={`${again}-${ref}`}
				className="grid max-w-2xl gap-6 pb-12"
				onSubmit={(e) => {
					e.preventDefault();
					const form = new FormData(e.currentTarget);
					save.mutate({
						ref,
						title: String(form.get("title") ?? ""),
						url: String(form.get("url") ?? "").trim(),
						difficulty: form.get("difficulty") as ProblemInput["difficulty"],
						minutes: Number(form.get("minutes")),
						solved: form.get("solved") as ProblemInput["solved"],
					});
				}}
			>
				{saved && (
					<p ref={note} className="rounded-lg bg-lichen px-4 py-3">
						{savedText(saved)}
					</p>
				)}
				<Field label="Name">
					<input
						ref={name}
						name="title"
						required
						maxLength={200}
						defaultValue={chosen?.title}
						className={inputClass}
					/>
				</Field>
				<Field label="Link" hint="Optional.">
					<input
						name="url"
						type="url"
						maxLength={500}
						defaultValue={chosen?.url ?? ""}
						className={inputClass}
					/>
				</Field>
				<Choices
					label="Difficulty"
					name="difficulty"
					defaultValue={chosen?.difficulty ?? "medium"}
					options={[
						["easy", "Easy"],
						["medium", "Medium"],
						["hard", "Hard"],
					]}
				/>
				<Field label="Minutes">
					<input
						name="minutes"
						type="number"
						inputMode="numeric"
						min={1}
						max={600}
						required
						className={`${inputClass} max-w-32`}
					/>
				</Field>
				<Choices
					label="How did you solve it?"
					name="solved"
					options={[
						["alone", "On my own"],
						["hint", "With a hint"],
						["no", "I did not"],
					]}
				/>
				{save.error && <ErrorNote>{problemText(save.error)}</ErrorNote>}
				<div>
					<Button type="submit" disabled={save.isPending}>
						{save.isPending ? "Saving" : "Save result"}
					</Button>
				</div>
			</form>
			<Section title="Coming back">
				{problems.length === 0 && (
					<Empty>
						<p>No problems yet. The first one you log appears here.</p>
					</Empty>
				)}
				{problems.length > 0 && (
					<ul className="divide-y border-y">
						{problems.map((p) => (
							<li
								key={p.key}
								className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"
							>
								<span>
									{p.url ? (
										<a
											href={p.url}
											target="_blank"
											rel="noreferrer"
											className="inline-flex min-h-11 items-center font-semibold text-canopy underline underline-offset-4"
										>
											{p.title}
										</a>
									) : (
										<span className="font-semibold">{p.title}</span>
									)}
									<span className="block text-muted-foreground">
										{longDate(p.due)}
									</span>
								</span>
								<span className="flex items-center gap-3">
									{p.last && (
										<Tag tone={p.last === "again" ? "gap" : "plain"}>
											{RATING[p.last]}
										</Tag>
									)}
									<Link
										to="/drills/problems"
										search={{ again: p.id }}
										className={buttonClass({ variant: "quiet" })}
									>
										Log again
									</Link>
								</span>
							</li>
						))}
					</ul>
				)}
			</Section>
		</>
	);
}
