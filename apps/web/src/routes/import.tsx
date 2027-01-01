import { ROUNDS, type Round } from "@slothprep/core/sessions";
import { readTranscript, splitTurns } from "@slothprep/core/transcript";
import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useDeferredValue, useMemo, useState } from "react";
import {
	Button,
	Choices,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
} from "#/components/ui";
import { pageTitle, problemText } from "#/lib/page";
import { importQuery, importTranscript } from "#/server/scores";
import { ROUND_LABEL } from "./mock/index";

export const Route = createFileRoute("/import")({
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(importQuery)
			: undefined,
	head: () => pageTitle("Import a transcript"),
	component: ImportPage,
});

function ImportPage() {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const { data } = useSuspenseQuery(importQuery);
	const [text, setText] = useState("");
	const [chosen, setChosen] = useState<string | null>(null);
	const pasted = useDeferredValue(text);
	// What was ticked by hand, as long as it is about this text.
	const [ticked, setTicked] = useState<string[] | null>(null);
	const first = useMemo(() => readTranscript(pasted), [pasted]);
	const byHand = ticked?.filter((n) =>
		first.speakers.some((s) => s.name === n),
	);
	const names = byHand?.length
		? byHand
		: first.speakers.filter((s) => s.likely).map((s) => s.name);
	const key = names.join("\n");
	const transcript = useMemo(
		() => readTranscript(pasted, { people: key.split("\n") }),
		[pasted, key],
	);
	const people = transcript.speakers.filter((s) => names.includes(s.name));
	const doubtful = transcript.speakers.filter((s) => !s.likely);
	const you = people.find((s) => s.name === chosen)?.name ?? transcript.you;
	const split = you ? splitTurns(transcript, { you }) : null;
	const answers = split?.turns.length ?? 0;
	const save = useMutation({
		mutationFn: (form: FormData) =>
			importTranscript({
				data: {
					company: String(form.get("company") ?? "") || null,
					round: String(form.get("round")) as Round,
					date: String(form.get("date")),
					kind: String(form.get("kind")) as "mock" | "debrief",
					text,
					you: you ?? "",
					people: names,
				},
			}),
		onSuccess: async (id) => {
			await client.invalidateQueries({ queryKey: ["files"] });
			await navigate({ to: "/history/$id", params: { id } });
		},
	});

	return (
		<>
			<PageHeader
				title="Import a transcript"
				lead="Practised somewhere else, or wrote down a real interview? Paste it here. It is saved to career-ops and scored on content, not on delivery."
			/>
			<form
				className="grid max-w-2xl gap-6 pb-10"
				onSubmit={(e) => {
					e.preventDefault();
					save.mutate(new FormData(e.currentTarget));
				}}
			>
				<Field
					label="Transcript"
					hint="Each turn starts with who speaks, for example “Interviewer: Why us?”"
				>
					<textarea
						rows={12}
						required
						maxLength={500_000}
						value={text}
						onChange={(e) => setText(e.target.value)}
						className={inputClass}
					/>
				</Field>
				{pasted.trim() && transcript.speakers.length === 0 && (
					<p className="border-control border-l-4 bg-sunken px-5 py-4">
						No speakers found. Start each turn with a name and a colon.
					</p>
				)}
				{(transcript.speakers.length > 2 || doubtful.length > 0) && (
					<fieldset>
						<legend className="font-semibold">Who was there?</legend>
						<p className="pb-1.5 text-muted-foreground">
							Tick everyone who spoke. The words of anyone left out stay in the
							answer or question before them.
						</p>
						<div className="flex flex-wrap gap-2">
							{transcript.speakers.map((s) => (
								<label
									key={s.name}
									className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-control bg-surface px-4 has-checked:border-canopy has-checked:bg-lichen"
								>
									<input
										type="checkbox"
										checked={names.includes(s.name)}
										onChange={(e) =>
											setTicked(
												e.target.checked
													? [...names, s.name]
													: names.filter((n) => n !== s.name),
											)
										}
										className="size-4 accent-canopy"
									/>
									{s.name}
								</label>
							))}
						</div>
					</fieldset>
				)}
				{people.length > 0 && (
					<fieldset>
						<legend className="pb-1.5 font-semibold">Which one is you?</legend>
						<div className="flex flex-wrap gap-2">
							{people.map((s) => (
								<label
									key={s.name}
									className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-control bg-surface px-4 has-checked:border-canopy has-checked:bg-lichen"
								>
									<input
										type="radio"
										name="you"
										required
										checked={s.name === you}
										onChange={() => setChosen(s.name)}
										className="size-4 accent-canopy"
									/>
									{s.name}, {s.turns} turn{s.turns === 1 ? "" : "s"}
								</label>
							))}
						</div>
						{you && (
							<p role="status" className="pt-2 text-muted-foreground">
								{answers} answer{answers === 1 ? "" : "s"}
							</p>
						)}
					</fieldset>
				)}
				{split && answers > 0 && <Split {...split} />}
				<Choices
					label="What was it?"
					name="kind"
					options={[
						["mock", "A practice interview"],
						["debrief", "A real interview"],
					]}
				/>
				<Field label="Company">
					<select name="company" className={inputClass}>
						<option value="">None, general practice</option>
						{data.companies.map((c) => (
							<option key={c.slug} value={c.slug}>
								{c.role ? `${c.company}, ${c.role}` : c.company}
							</option>
						))}
					</select>
				</Field>
				<Field label="Round">
					<select name="round" defaultValue="behavioral" className={inputClass}>
						{ROUNDS.map((r) => (
							<option key={r} value={r}>
								{ROUND_LABEL[r]}
							</option>
						))}
					</select>
				</Field>
				<Field label="Date">
					<input
						name="date"
						type="date"
						required
						max={data.today}
						defaultValue={data.today}
						className={inputClass}
					/>
				</Field>
				{save.error && <ErrorNote>{problemText(save.error)}</ErrorNote>}
				<div>
					<Button
						type="submit"
						disabled={save.isPending || !you || answers === 0}
					>
						{save.isPending ? "Saving" : "Import and score"}
					</Button>
				</div>
			</form>
		</>
	);
}

/** What will be saved, so words that ended up in the wrong place are seen. */
function Split({ turns, after }: ReturnType<typeof splitTurns>) {
	return (
		<section aria-labelledby="split">
			<h2 id="split" className="pb-1.5 font-semibold">
				How it is read
			</h2>
			<ol
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				aria-labelledby="split"
				className="relative max-h-96 divide-y overflow-y-auto border-y"
			>
				{turns.map((t, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: shown in order, never moved
					<li key={i} className="grid gap-1 py-3 pr-2">
						<p className="line-clamp-3 whitespace-pre-line text-muted-foreground">
							{t.question || "No question before this answer"}
						</p>
						<p className="whitespace-pre-line">{t.answer}</p>
					</li>
				))}
			</ol>
			{after && (
				<p className="pt-3 text-muted-foreground">
					<strong>Not saved,</strong> because no answer follows: {after}
				</p>
			)}
		</section>
	);
}
