import { speakingSeconds } from "@slothprep/core/measure";
import type { Story, StoryPatch } from "@slothprep/core/stories";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { NotFound } from "#/components/not-found";
import { TimeRuler } from "#/components/time-ruler";
import {
	Button,
	buttonClass,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
	Section,
} from "#/components/ui";
import { saveStory, storyQuery } from "#/server/workspace";
import { storyText } from "./index";

export const Route = createFileRoute("/stories/$id")({
	validateSearch: z.object({ edit: z.boolean().optional().catch(undefined) }),
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(storyQuery(params.id))
			: undefined,
	component: StoryPage,
});

const PARTS = [
	["situation", "Situation"],
	["task", "Task"],
	["action", "Action"],
	["result", "Result"],
	["reflection", "Reflection"],
] as const;

function StoryPage() {
	const { id } = Route.useParams();
	const { edit } = Route.useSearch();
	const { data } = useSuspenseQuery(storyQuery(id));
	if (!data) return <NotFound what="story" />;
	return edit ? (
		<Edit key={data.version} story={data.story} version={data.version} />
	) : (
		<Read story={data.story} />
	);
}

function Read({ story }: { story: Story }) {
	return (
		<>
			<PageHeader
				title={story.title}
				lead={story.source}
				actions={
					<Link
						to="/stories/$id"
						params={{ id: story.id }}
						search={{ edit: true }}
						className={buttonClass({ variant: "quiet" })}
					>
						Edit story
					</Link>
				}
			/>
			<TimeRuler
				className="max-w-xl pb-10"
				label="As written, spoken"
				seconds={speakingSeconds(storyText(story))}
			/>
			<div className="grid gap-x-12 lg:grid-cols-[1fr_20rem]">
				<dl className="grid gap-6 pb-10">
					{PARTS.map(([key, label]) => (
						<div key={key} className="max-w-prose">
							<dt className="font-bold">{label}</dt>
							<dd className="text-lg leading-relaxed">
								{story[key] || (
									<span className="text-clay">Nothing written yet.</span>
								)}
							</dd>
						</div>
					))}
				</dl>
				<div>
					<Section title="Anchors">
						{story.anchors.length > 0 ? (
							<ol className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-canopy">
								{story.anchors.map((a) => (
									<li key={a} className="pl-2">
										{a}
									</li>
								))}
							</ol>
						) : (
							<p className="text-muted-foreground">
								Add five short cues so you can tell it without the text.
							</p>
						)}
					</Section>
					{(story.firstLine || story.lastLine) && (
						<Section title="Opening and close">
							{story.firstLine && <p>“{story.firstLine}”</p>}
							{story.lastLine && <p className="pt-3">“{story.lastLine}”</p>}
						</Section>
					)}
					{story.doNotClaim.length > 0 && (
						<Section title="Do not claim">
							<ul className="grid gap-2 text-clay">
								{story.doNotClaim.map((d) => (
									<li key={d}>{d}</li>
								))}
							</ul>
						</Section>
					)}
				</div>
			</div>
		</>
	);
}

const lines = (v: FormDataEntryValue | null) =>
	String(v ?? "")
		.split("\n")
		.map((l) => l.trim())
		.filter(Boolean);

function Edit({ story, version }: { story: Story; version: string }) {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const save = useMutation({
		mutationFn: (patch: StoryPatch) =>
			saveStory({ data: { id: story.id, version, patch } }),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: ["files"] });
			await navigate({ search: {} });
		},
	});

	function submit(form: FormData) {
		const text = (k: string) => String(form.get(k) ?? "").trim();
		const next = {
			situation: text("situation"),
			task: text("task"),
			action: text("action"),
			result: text("result"),
			reflection: text("reflection"),
			firstLine: text("firstLine"),
			lastLine: text("lastLine"),
			tags: text("tags")
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean),
			anchors: lines(form.get("anchors")),
			doNotClaim: lines(form.get("doNotClaim")),
		};
		// Send only what changed, so untouched lines keep their exact text.
		const patch = Object.fromEntries(
			Object.entries(next).filter(
				([k, v]) =>
					JSON.stringify(v) !== JSON.stringify(story[k as keyof typeof next]),
			),
		);
		save.mutate(patch);
	}

	return (
		<>
			<PageHeader title={story.title} lead="Saved to your story bank file." />
			<form
				className="grid max-w-2xl gap-6"
				onSubmit={(e) => {
					e.preventDefault();
					submit(new FormData(e.currentTarget));
				}}
			>
				{PARTS.map(([key, label]) => (
					<Field key={key} label={label}>
						<textarea
							name={key}
							rows={3}
							required={key === "action"}
							maxLength={4000}
							defaultValue={story[key]}
							className={inputClass}
						/>
					</Field>
				))}
				<Field
					label="Anchors"
					hint="One per line. Five short cues you can recall."
				>
					<textarea
						name="anchors"
						rows={5}
						defaultValue={story.anchors.join("\n")}
						className={inputClass}
					/>
				</Field>
				<Field label="First line" hint="Say these two word for word.">
					<input
						name="firstLine"
						maxLength={500}
						defaultValue={story.firstLine}
						className={inputClass}
					/>
				</Field>
				<Field label="Last line">
					<input
						name="lastLine"
						maxLength={500}
						defaultValue={story.lastLine}
						className={inputClass}
					/>
				</Field>
				<Field
					label="Do not claim"
					hint="One per line. Things this story must never say."
				>
					<textarea
						name="doNotClaim"
						rows={2}
						defaultValue={story.doNotClaim.join("\n")}
						className={inputClass}
					/>
				</Field>
				<Field label="Best for questions about" hint="Separate with commas.">
					<input
						name="tags"
						defaultValue={story.tags.join(", ")}
						className={inputClass}
					/>
				</Field>
				{save.error && <ErrorNote>{save.error.message}</ErrorNote>}
				<div className="flex gap-3">
					<Button type="submit" disabled={save.isPending}>
						{save.isPending ? "Saving" : "Save story"}
					</Button>
					<Link
						to="/stories/$id"
						params={{ id: story.id }}
						className={buttonClass({ variant: "plain" })}
					>
						Cancel
					</Link>
				</div>
			</form>
		</>
	);
}
