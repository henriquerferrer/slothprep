import { longDate } from "@slothprep/core/dates";
import { ROUNDS, type Round, RoundSchema } from "@slothprep/core/sessions";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import {
	Button,
	buttonClass,
	Choices,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
	Section,
} from "#/components/ui";
import { pageTitle, problemText } from "#/lib/page";
import { remember, useRemembered } from "#/lib/remembered";
import { setupQuery, startMock } from "#/server/mock";

export const Route = createFileRoute("/mock/")({
	validateSearch: z.object({
		/** Company slug to start with. */
		company: z.string().optional().catch(undefined),
		round: RoundSchema.optional().catch(undefined),
		/** A question the interviewer should open with. */
		ask: z.string().max(1000).optional().catch(undefined),
	}),
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(setupQuery)
			: undefined,
	head: () => pageTitle("Mock interview"),
	component: SetupPage,
});

export const ROUND_LABEL: Record<Round, string> = {
	screen: "Recruiter screen",
	"hiring-manager": "Hiring manager",
	technical: "Technical, talking",
	"system-design": "System design, talking",
	behavioral: "Behavioral",
	onsite: "Onsite, mixed",
	final: "Final",
};

function SetupPage() {
	const { company, ask, round } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data } = useSuspenseQuery(setupQuery);
	const last = useRemembered("mock-delivery");
	const delivery = data.voice && last === "spoken" ? "spoken" : "typed";
	const start = useMutation({
		mutationFn: (form: FormData) => {
			const text = (k: string) => String(form.get(k) ?? "").trim();
			if (data.voice) remember("mock-delivery", text("delivery"));
			return startMock({
				data: {
					slug: text("company") || null,
					delivery: text("delivery") === "spoken" ? "spoken" : "typed",
					setup: {
						round: text("round") as Round,
						interviewer: text("interviewer"),
						style: text("style") as "neutral",
						questions: Number(text("questions")),
						minutes: Number(text("minutes")),
						focus: text("focus")
							.split("\n")
							.map((l) => l.trim())
							.filter(Boolean)
							.slice(0, 12),
					},
				},
			});
		},
		onSuccess: (id) => navigate({ to: "/mock/$id", params: { id } }),
	});

	return (
		<>
			<PageHeader
				title="Mock interview"
				lead="The interviewer stays in character and gives no feedback until it is over."
			/>
			{data.unfinished.length > 0 && (
				<Section title="Not finished">
					<ul className="divide-y border-y">
						{data.unfinished.map((m) => (
							<li key={m.id}>
								<Link
									to="/mock/$id"
									params={{ id: m.id }}
									className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-3 hover:bg-lichen/50"
								>
									<span>
										<strong>{m.company || "Practice"}</strong>,{" "}
										{ROUND_LABEL[m.round].toLowerCase()}
									</span>
									<span className="text-muted-foreground">
										{longDate(m.startedOn)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			)}
			<form
				className="grid max-w-2xl gap-6 pb-10"
				onSubmit={(e) => {
					e.preventDefault();
					start.mutate(new FormData(e.currentTarget));
				}}
			>
				<Field label="Company">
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
				<Field label="Round">
					<select
						name="round"
						defaultValue={round ?? "behavioral"}
						className={inputClass}
					>
						{ROUNDS.map((r) => (
							<option key={r} value={r}>
								{ROUND_LABEL[r]}
							</option>
						))}
					</select>
				</Field>
				<Field
					label="Who is interviewing?"
					hint="Optional, for example: engineering manager, 15 years in payments."
				>
					<input name="interviewer" maxLength={200} className={inputClass} />
				</Field>
				<Choices
					label="Manner"
					name="style"
					defaultValue="neutral"
					options={[
						["friendly", "Friendly"],
						["neutral", "Hard to read"],
						["tough", "Sceptical"],
					]}
				/>
				<div>
					<Choices
						key={delivery}
						label="Your answers"
						name="delivery"
						defaultValue={delivery}
						options={[
							["typed", "Typed"],
							...(data.voice ? ([["spoken", "Out loud"]] as const) : []),
						]}
					/>
					<p className="pt-1.5 text-muted-foreground">
						{data.voice ? (
							"Out loud, the interviewer speaks too, and hears when you are done. Your voice stays on this computer; Claude gets the text."
						) : (
							<>
								Say each one out loud, then type it as you said it. To talk with
								the interviewer, run <code>just voice-setup</code> once. It
								needs a Mac with Apple silicon and 3.5 GB of space.
							</>
						)}
					</p>
				</div>
				<div className="grid grid-cols-2 gap-4">
					<Field label="Questions">
						<input
							name="questions"
							type="number"
							min={1}
							max={12}
							required
							defaultValue={ask ? 1 : 5}
							className={inputClass}
						/>
					</Field>
					<Field label="Minutes">
						<input
							name="minutes"
							type="number"
							min={5}
							max={90}
							required
							defaultValue={30}
							className={inputClass}
						/>
					</Field>
				</div>
				<Field
					label="Questions it must ask"
					hint="Optional, one per line. They come first. If there are more than the number above, all are asked as long as the minutes last."
				>
					<textarea
						name="focus"
						rows={3}
						defaultValue={ask}
						className={inputClass}
					/>
				</Field>
				{start.error && <ErrorNote>{problemText(start.error)}</ErrorNote>}
				<div className="flex flex-wrap items-center gap-3">
					<Button type="submit" disabled={start.isPending}>
						Start the interview
					</Button>
					<Link to="/questions" className={buttonClass({ variant: "plain" })}>
						Questions you were asked
					</Link>
					<Link to="/mock/names" className={buttonClass({ variant: "plain" })}>
						{data.names === 0
							? "Names you must not say"
							: `${data.names} name${data.names === 1 ? "" : "s"} you must not say`}
					</Link>
					<Link
						to="/mock/briefing"
						search={{ company }}
						className={buttonClass({ variant: "plain" })}
					>
						Use a voice app instead
					</Link>
				</div>
			</form>
		</>
	);
}
