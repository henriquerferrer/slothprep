import { longDate } from "@slothprep/core/dates";
import { speakingSeconds } from "@slothprep/core/measure";
import {
	STORY_LIMITS,
	type Story,
	type StoryPatch,
	StoryPatchSchema,
} from "@slothprep/core/stories";
import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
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
import { Unsaved } from "#/components/unsaved";
import { announce } from "#/lib/announce";
import { pageTitle, problemText } from "#/lib/page";
import { figuresQuery, saveStory, storyQuery } from "#/server/workspace";
import { storyText } from "./index";

export const Route = createFileRoute("/stories/$id")({
	validateSearch: z.object({ edit: z.boolean().optional().catch(undefined) }),
	loader: ({ context, params }) =>
		context.connected
			? context.queryClient.ensureQueryData(storyQuery(params.id))
			: undefined,
	head: ({ loaderData, match }) =>
		pageTitle(
			loaderData
				? `${match.search.edit ? "Edit: " : ""}${loaderData.story.title}`
				: "Story",
		),
	component: StoryPage,
});

type Opened = { story: Story; version: string };

const PARTS = [
	["situation", "Situation"],
	["task", "Task"],
	["action", "Action"],
	["result", "Result"],
	["reflection", "Reflection"],
] as const;

const FIELD_LABEL = {
	...(Object.fromEntries(PARTS) as Record<(typeof PARTS)[number][0], string>),
	anchors: "Anchors",
	firstLine: "First line",
	lastLine: "Last line",
	doNotClaim: "Do not claim",
	tags: "Best for questions about",
};

function StoryPage() {
	const { id } = Route.useParams();
	const { edit } = Route.useSearch();
	const { data } = useSuspenseQuery(storyQuery(id));
	if (edit) return <EditStory key={id} opened={data} />;
	return data ? <Read story={data.story} /> : <NotFound what="story" />;
}

/** Holds on to the story as it was opened, so a refetch cannot reset the form. */
function EditStory({ opened }: { opened: Opened | null }) {
	const [first] = useState(opened);
	return first ? <Edit {...first} /> : <NotFound what="story" />;
}

function Read({ story }: { story: Story }) {
	return (
		<>
			<PageHeader
				title={story.title}
				lead={story.source}
				actions={
					<>
						<Link
							to="/rehearse"
							search={{ story: story.id }}
							className={buttonClass()}
						>
							Rehearse
						</Link>
						<Link
							to="/stories/$id"
							params={{ id: story.id }}
							search={{ edit: true }}
							className={buttonClass({ variant: "quiet" })}
						>
							Edit story
						</Link>
					</>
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
					<Figures story={story} />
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

const sayProvenance = (text: string) => {
	const day = /^user-stated\s+(\d{4}-\d{2}-\d{2})$/i.exec(text)?.[1];
	if (day) return `You confirmed its figures on ${longDate(day)}.`;
	if (/^source:\s*cv\.md$/i.test(text)) return "Its figures come from your CV.";
	if (/^derived-unverified$/i.test(text)) {
		return "Nobody has checked its figures yet.";
	}
	if (/^user-cannot-confirm$/i.test(text)) {
		return "You could not confirm its figures. Tell it without them.";
	}
	return text && `Its figures: ${text}`;
};
const quoted = (claims: string[]) =>
	new Intl.ListFormat("en", { type: "conjunction" }).format(
		claims.map((c) => `“${c}”`),
	);

/** Where the numbers in a story come from, so that none is said on trust. */
function Figures({ story }: { story: Story }) {
	const { data } = useQuery(figuresQuery(story.id));
	const of = (state: string) =>
		(data ?? []).filter((f) => f.state === state).map((f) => f.claim);
	const unverified = of("unverified");
	const partly = of("partly");
	const from = sayProvenance(story.provenance.trim());
	if (!from && unverified.length === 0 && partly.length === 0) return null;
	return (
		<Section title="Figures">
			<div className="grid gap-2">
				{from && <p>{from}</p>}
				{unverified.length > 0 && (
					<p>
						Your CV does not have {quoted(unverified)}. Know where{" "}
						{unverified.length === 1 ? "it comes" : "they come"} from before you
						say {unverified.length === 1 ? "it" : "them"}.
					</p>
				)}
				{partly.length > 0 && (
					<p>Your CV tells of this, but without {quoted(partly)}.</p>
				)}
			</div>
		</Section>
	);
}

const lines = (v: FormDataEntryValue | null) =>
	String(v ?? "")
		.split("\n")
		.map((l) => l.trim())
		.filter(Boolean);

function Edit({ story, version }: Opened) {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const [dirty, setDirty] = useState(false);
	const save = useMutation({
		mutationFn: (edit: { patch: StoryPatch; version: string }) => {
			const checked = StoryPatchSchema.safeParse(edit.patch);
			if (!checked.success) {
				const field = checked.error.issues[0]?.path[0] as keyof StoryPatch;
				throw new Error(
					STORY_LIMITS[field] ?? "One of the fields is too long.",
				);
			}
			return saveStory({ data: { id: story.id, opened: story, ...edit } });
		},
		onSuccess: async (result) => {
			if (!result.saved) return;
			await client.invalidateQueries({ queryKey: ["files"] });
			await navigate({
				params: { id: result.id },
				search: {},
				ignoreBlocker: true,
			});
			announce("Story saved");
		},
	});
	// Set when this story was changed by another program since it was opened.
	const conflict = save.data?.saved === false ? save.data : null;
	/** Fields of an edit that someone else changed too. */
	const clashes = (patch: StoryPatch) =>
		(Object.keys(patch) as (keyof typeof FIELD_LABEL)[]).filter(
			(f) =>
				conflict &&
				JSON.stringify(conflict.story[f]) !== JSON.stringify(story[f]),
		);
	// The edit as last submitted: what the page has shown the clashes of.
	const [submitted, setSubmitted] = useState<StoryPatch>({});
	const replaced = clashes(submitted);
	// Where the reader was, to go back there when they decide to stay.
	const lastField = useRef<HTMLElement | null>(null);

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
		setSubmitted(patch);
		// Something new would be replaced: show it first.
		if (clashes(patch).some((f) => !replaced.includes(f))) return;
		save.mutate({ patch, version: conflict?.version ?? version });
	}

	return (
		<>
			<PageHeader title={story.title} lead="Saved to your story bank file." />
			<form
				className="grid max-w-2xl gap-6"
				onInput={(e) => {
					setDirty(true);
					lastField.current = e.target as HTMLElement;
				}}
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
				{save.error && <ErrorNote>{problemText(save.error)}</ErrorNote>}
				{conflict && (
					<ErrorNote>
						This story changed in another program since you opened it. Saving
						replaces only the fields you edited here.
					</ErrorNote>
				)}
				{replaced.length > 0 && (
					<section aria-label="In the file now" className="grid gap-3">
						<p className="font-semibold">
							Your version would replace this text in the file:
						</p>
						<dl className="grid gap-3">
							{replaced.map((f) => (
								<div key={f}>
									<dt className="text-muted-foreground">{FIELD_LABEL[f]}</dt>
									<dd className="whitespace-pre-line">
										{[conflict?.story[f]].flat().join("\n") ||
											"Nothing. It was removed."}
									</dd>
								</div>
							))}
						</dl>
					</section>
				)}
				<Unsaved dirty={dirty} onStay={() => lastField.current?.focus()} />
				<div className="flex gap-3">
					<Button type="submit" disabled={save.isPending}>
						{save.isPending
							? "Saving"
							: conflict
								? "Save my changes anyway"
								: "Save story"}
					</Button>
					<Link
						to="/stories/$id"
						params={{ id: story.id }}
						ignoreBlocker
						className={buttonClass({ variant: "plain" })}
					>
						Cancel
					</Link>
				</div>
			</form>
		</>
	);
}
