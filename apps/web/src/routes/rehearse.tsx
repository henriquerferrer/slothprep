import { MODES, type Mode } from "@slothprep/core/rehearsal-modes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { RehearsalRoom } from "#/components/rehearse/room";
import {
	Button,
	buttonClass,
	Empty,
	Field,
	inputClass,
	PageHeader,
} from "#/components/ui";
import { pageTitle } from "#/lib/page";
import { ModeSchema } from "#/server/rehearse";
import { storiesQuery } from "#/server/workspace";

export const Route = createFileRoute("/rehearse")({
	validateSearch: z.object({
		story: z.string().max(300).optional().catch(undefined),
		mode: ModeSchema.optional().catch(undefined),
		/** Picks the question, so a reload asks the same one. */
		n: z.number().int().min(0).max(9999).optional().catch(undefined),
	}),
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(storiesQuery)
			: undefined,
	head: ({ match }) =>
		pageTitle(
			match.search.mode && match.search.n !== undefined
				? `Rehearse: ${MODES[match.search.mode].label.toLowerCase()}`
				: "Rehearse a story",
		),
	component: RehearsePage,
});

const draw = () => Math.floor(Math.random() * 10_000);

function RehearsePage() {
	const { story: id, mode, n } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data } = useSuspenseQuery(storiesQuery);
	const story = data.stories.find((s) => s.id === id) ?? null;
	const begun = mode !== undefined && n !== undefined;

	if (data.stories.length === 0) {
		return (
			<>
				<PageHeader title="Rehearse a story" />
				<Empty>
					<p>
						Your story bank is empty. Ask career-ops to add stories to{" "}
						<code>interview-prep/story-bank.md</code>, then rehearse them here.
					</p>
				</Empty>
			</>
		);
	}
	if (begun && (story || mode === "cold")) {
		return (
			<RehearsalRoom
				key={`${mode}-${id}-${n}`}
				stories={data.stories}
				story={mode === "cold" ? null : story}
				mode={mode}
				n={n}
				onAgain={() => navigate({ search: (s) => ({ ...s, n: draw() }) })}
			/>
		);
	}
	return (
		<>
			<PageHeader
				title="Rehearse a story"
				lead="The story stays hidden until you have told it. Then you see what was lost on the way."
			/>
			{id && !story && (
				<div className="max-w-2xl pb-8">
					<Empty
						action={
							<Link to="/stories" className={buttonClass({ variant: "quiet" })}>
								Open stories
							</Link>
						}
					>
						<p>
							This story is not in your bank any more. Choose another one below.
						</p>
					</Empty>
				</div>
			)}
			<form
				className="grid max-w-2xl gap-6 pb-10"
				onSubmit={(e) => {
					e.preventDefault();
					const form = new FormData(e.currentTarget);
					const chosen = ModeSchema.parse(form.get("mode"));
					void navigate({
						search: {
							mode: chosen,
							n: draw(),
							...(chosen !== "cold" && { story: String(form.get("story")) }),
						},
					});
				}}
			>
				<Field label="Story">
					<select
						name="story"
						defaultValue={story?.id ?? data.stories[0]?.id}
						className={inputClass}
					>
						{data.stories.map((s) => (
							<option key={s.id} value={s.id}>
								{s.title}
							</option>
						))}
					</select>
				</Field>
				<fieldset>
					<legend className="pb-1.5 font-semibold">How</legend>
					<div className="divide-y border-y">
						{(Object.keys(MODES) as Mode[]).map((m) => (
							<label
								key={m}
								className="flex min-h-11 cursor-pointer items-start gap-3 px-2 py-3 hover:bg-lichen/50 has-checked:bg-lichen"
							>
								<input
									type="radio"
									name="mode"
									value={m}
									defaultChecked={m === (mode ?? "recall")}
									aria-label={MODES[m].label}
									aria-describedby={`about-${m}`}
									className="mt-1 size-4 accent-canopy"
								/>
								<span>
									<strong>{MODES[m].label}</strong>
									<span
										id={`about-${m}`}
										className="block text-muted-foreground"
									>
										{MODES[m].about}
									</span>
								</span>
							</label>
						))}
					</div>
				</fieldset>
				<div>
					<Button type="submit">Start</Button>
				</div>
			</form>
		</>
	);
}
