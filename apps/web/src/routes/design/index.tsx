import { localDay, longDate } from "@slothprep/core/dates";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { AskThisTime } from "#/components/design/ask";
import {
	Button,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
	Section,
} from "#/components/ui";
import { pageTitle, problemText } from "#/lib/page";
import { designSetupQuery, startDesign } from "#/server/design";

export const Route = createFileRoute("/design/")({
	validateSearch: z.object({
		/** The problem to start with. */
		problem: z.string().max(300).optional().catch(undefined),
		/** Company slug to start with. */
		company: z.string().max(300).optional().catch(undefined),
		/** A question to have an answer to this time. */
		ask: z.string().max(1000).optional().catch(undefined),
	}),
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(designSetupQuery)
			: undefined,
	head: () => pageTitle("System design"),
	component: SetupPage,
});

const OWN = "own problem";

function SetupPage() {
	const { problem, company, ask } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data } = useSuspenseQuery(designSetupQuery);
	// What was not done yet, or else what was done the longest time ago.
	const first =
		data.problems.find((p) => p.id === problem) ??
		[...data.problems].sort((a, b) =>
			(a.last ?? "").localeCompare(b.last ?? ""),
		)[0];
	const [chosen, setChosen] = useState(first?.id ?? OWN);
	const start = useMutation({
		mutationFn: (form: FormData) => {
			const text = (k: string) => String(form.get(k) ?? "").trim();
			const own = { title: text("title"), text: text("text") };
			if (chosen === OWN && !(own.title && own.text)) {
				throw new Error("Give your problem a name and a text.");
			}
			return startDesign({
				data: {
					problem: chosen === OWN ? null : chosen,
					own,
					slug: text("company") || null,
					ask: ask ?? "",
				},
			});
		},
		onSuccess: (id) => navigate({ to: "/design/$id", params: { id } }),
	});
	const option = (id: string, name: string, about?: string) => (
		<label
			key={id}
			className="flex cursor-pointer gap-3 py-3 has-checked:bg-lichen md:px-3"
		>
			<input
				type="radio"
				name="problem"
				value={id}
				checked={chosen === id}
				onChange={() => setChosen(id)}
				aria-describedby={about && `about-${id}`}
				aria-label={name}
				className="mt-1 size-5 shrink-0 accent-canopy"
			/>
			<span className="grid min-h-8 gap-0.5">
				<strong>{name}</strong>
				{about && <span id={`about-${id}`}>{about}</span>}
			</span>
		</label>
	);
	return (
		<>
			<PageHeader
				title="System design"
				lead={`Five steps in ${data.minutes} minutes. Each one opens after the one before it was reviewed.`}
			/>
			{data.unfinished.length > 0 && (
				<Section title="Not finished">
					<ul className="divide-y border-y">
						{data.unfinished.map((d) => (
							<li key={d.id}>
								<Link
									to="/design/$id"
									params={{ id: d.id }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-3 hover:bg-lichen/50"
								>
									<span>
										<strong>{d.title}</strong>
										{d.step && `, at ${d.step}`}
									</span>
									<span className="text-muted-foreground">
										{longDate(localDay(d.startedAt))}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}
			<form
				className="grid max-w-3xl gap-6 pb-10"
				onSubmit={(e) => {
					e.preventDefault();
					start.mutate(new FormData(e.currentTarget));
				}}
			>
				{ask && <AskThisTime question={ask} />}
				<fieldset>
					<legend className="pb-2 font-bold text-xl">Problem</legend>
					<div className="divide-y border-y">
						{data.problems.map((p) =>
							option(
								p.id,
								p.last
									? `${p.title}, last on ${longDate(localDay(p.last))}`
									: p.title,
								p.text,
							),
						)}
						{option(OWN, "Your own problem")}
					</div>
				</fieldset>
				{chosen === OWN && (
					<>
						<Field label="Name of the problem">
							<input
								name="title"
								maxLength={120}
								required
								className={inputClass}
							/>
						</Field>
						<Field label="The problem">
							<textarea
								name="text"
								rows={4}
								maxLength={5000}
								required
								placeholder="What is to be designed, for whom, and what must never happen."
								className={inputClass}
							/>
						</Field>
					</>
				)}
				<Field
					label="Company"
					hint="Optional. The score then asks for the level of that role."
				>
					<select
						name="company"
						defaultValue={company ?? ""}
						className={inputClass}
					>
						<option value="">None, general practice</option>
						{data.companies.map((c) => (
							<option key={c.slug} value={c.slug}>
								{c.role ? `${c.company}, ${c.role}` : c.company}
							</option>
						))}
					</select>
				</Field>
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				<div>
					<Button type="submit" disabled={start.isPending}>
						Start the design
					</Button>
				</div>
			</form>
		</>
	);
}
