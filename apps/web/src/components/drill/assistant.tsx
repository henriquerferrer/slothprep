import {
	applyEdit,
	changedLines,
	type Edit,
	isIn,
	parseAssistant,
} from "@slothprep/core/ai-edit";
import type { Files } from "@slothprep/core/attempts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Markdown } from "#/components/markdown";
import { RunKey } from "#/components/run-key";
import { Button, ErrorNote, Field, inputClass } from "#/components/ui";
import { announce } from "#/lib/announce";
import type { Draft } from "#/lib/draft";
import { problemText } from "#/lib/page";
import { useStored } from "#/lib/stored";
import { cn } from "#/lib/utils";
import { askAssistant, type Talk, talkQuery } from "#/server/assistant";

/** The conversation in one attempt. Lives in the room, so it goes on behind the task. */
export function useAssistant({
	id,
	on,
	draft: code,
}: {
	id: string;
	on: boolean;
	draft: Draft;
}) {
	const client = useQueryClient();
	const { data: talk, isFetching } = useQuery({
		...talkQuery(id),
		enabled: on,
	});
	const replies = talk?.events.filter((e) => e.type === "reply").length ?? 0;
	const [draft, keep] = useStored(`ask-${id}`, () => ({
		text: "",
		/** Asked, and not known to be answered. Until then it is not lost. */
		sent: "",
		/** How many answers there were when it was asked. */
		after: 0,
	}));
	/** The answer so far, to what is being asked from this page. */
	const [now, setNow] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const refresh = useCallback(
		() => client.invalidateQueries({ queryKey: talkQuery(id).queryKey }),
		[client, id],
	);
	const asking = now !== null || (talk?.asking ?? false);
	// A question without an answer goes back into the box.
	useEffect(() => {
		if (!draft?.sent || !talk || asking || isFetching) return;
		const { sent, text, after } = draft;
		const answer = talk.events.some(
			(e) =>
				e.type === "prompt" &&
				e.n > after &&
				e.text === sent &&
				answered(talk.events, e.n),
		);
		if (answer) setProblem(null);
		keep({
			sent: "",
			...(!answer && { text: [sent, text].filter(Boolean).join("\n\n") }),
		});
	}, [draft, talk, asking, isFetching, keep]);
	const ask = async () => {
		const text = draft?.text.trim();
		if (!text || asking) return;
		setProblem(null);
		setNow("");
		keep({ text: "", sent: text, after: replies });
		try {
			// The newest code is what the assistant gets to see.
			if (!(await code.settle())) {
				throw new Error(
					code.state === "refused"
						? code.refusal
						: "Your newest code is not saved yet, so the assistant would see old code. It is being saved again. Then ask.",
				);
			}
			let answer = "";
			for await (const part of await askAssistant({ data: { id, text } })) {
				answer += part;
				setNow(answer);
			}
			announce("The assistant answered");
		} catch (e) {
			setProblem(problemText(e));
		}
		await refresh();
		setNow(null);
	};
	return {
		talk,
		draft,
		keep,
		now,
		asking,
		problem,
		ask,
	};
}

export function AssistantPanel({
	assistant: { talk, draft, keep, now, asking, problem, ask },
	files,
	taken,
	locked,
	onApply,
}: {
	assistant: ReturnType<typeof useAssistant>;
	files: Files;
	/** Applied from this page. The server may not know it yet. */
	taken: ReadonlySet<string>;
	/** The code cannot be changed right now. */
	locked: boolean;
	onApply: (n: number, i: number, edit: Edit) => void;
}) {
	// The newest words are at the bottom, where the question is asked.
	const end = useRef<HTMLDivElement>(null);
	const events = talk?.events ?? [];
	const length =
		events.filter((e) => e.type !== "accept").length + (now?.length ?? 0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when something is said
	useEffect(() => {
		const box = end.current?.parentElement;
		if (box) box.scrollTop = box.scrollHeight;
	}, [length]);

	return (
		<div className="flex flex-col lg:h-full">
			<section
				aria-label="Conversation"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				className="min-h-40 px-4 py-3 max-lg:max-h-[60dvh] max-lg:overflow-y-auto lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
			>
				{events.length === 0 && now === null && (
					<p className="max-w-prose text-muted-foreground">
						It sees your code, but not the task or the tests. Say what you want,
						what goes in and what comes out. You decide what is applied, and
						afterwards you see how you used it.
					</p>
				)}
				<Conversation
					events={events}
					files={files}
					locked={locked}
					taken={taken}
					onApply={onApply}
				/>
				{now !== null &&
					!events.some(
						(e) => e.type === "prompt" && !answered(events, e.n),
					) && <Asked text={draft?.sent ?? ""} />}
				{now !== null && <Answer text={now} n={null} files={files} />}
				{asking && !now && (
					<p className="py-2 text-muted-foreground">Answering</p>
				)}
				<div ref={end} />
			</section>
			<form
				className="grid gap-2 border-t px-4 py-3"
				onSubmit={(e) => {
					e.preventDefault();
					void ask();
				}}
			>
				{(talk?.problem ?? problem) && (
					<ErrorNote>{talk?.problem ?? problem}</ErrorNote>
				)}
				<Field label="Ask the assistant">
					<textarea
						rows={3}
						maxLength={20_000}
						disabled={!draft}
						value={draft?.text ?? ""}
						onChange={(e) => keep({ text: e.target.value })}
						onKeyDown={(e) => {
							if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
								e.preventDefault();
								void ask();
							}
						}}
						className={inputClass}
					/>
				</Field>
				<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
					<Button
						type="submit"
						aria-disabled={asking || !draft?.text.trim()}
						className="aria-disabled:opacity-60"
					>
						Ask
					</Button>
					<span className="pointer-coarse:hidden text-muted-foreground text-sm">
						<RunKey /> asks too.
					</span>
				</div>
			</form>
		</div>
	);
}

type Event = Talk["events"][number];
const answered = (events: readonly Event[], n: number) =>
	events.some((e) => e.type === "reply" && e.n === n);

/** What was said, with the changes that can be applied or were. */
export function Conversation({
	events,
	files,
	locked = false,
	taken: known,
	onApply,
}: {
	events: readonly Event[];
	files: Files;
	locked?: boolean;
	/** Applied from this page, in addition to what the events say. */
	taken?: ReadonlySet<string>;
	/** Without it, this is only to read. */
	onApply?: (n: number, i: number, edit: Edit) => void;
}) {
	const taken = new Set([
		...(known ?? []),
		...events.flatMap((e) => (e.type === "accept" ? [`${e.n}/${e.edit}`] : [])),
	]);
	return events.map((e) =>
		e.type === "prompt" ? (
			<Asked key={`asked-${e.n}`} text={e.text} />
		) : e.type === "reply" ? (
			<Answer
				key={`answer-${e.n}`}
				n={e.n}
				text={e.text}
				files={files}
				taken={taken}
				locked={locked}
				onApply={onApply}
			/>
		) : null,
	);
}

function Asked({ text }: { text: string }) {
	return (
		<div className="my-3 max-w-prose rounded-lg bg-sunken px-4 py-3">
			<p className="font-semibold">You asked</p>
			<p className="whitespace-pre-wrap break-words">{text}</p>
		</div>
	);
}

function Answer({
	text,
	n,
	files,
	taken,
	locked = false,
	onApply,
}: {
	text: string;
	/** Null while it is being written. */
	n: number | null;
	files: Files;
	taken?: ReadonlySet<string>;
	locked?: boolean;
	onApply?: ((n: number, i: number, edit: Edit) => void) | undefined;
}) {
	let edits = 0;
	return parseAssistant(text, Object.keys(files)).map((piece, at) => {
		if (piece.kind === "text") {
			// biome-ignore lint/suspicious/noArrayIndexKey: pieces only ever get longer
			return <Markdown key={at}>{piece.text}</Markdown>;
		}
		if (piece.kind === "coming") {
			return (
				// biome-ignore lint/suspicious/noArrayIndexKey: as above
				<p key={at} className="py-2 text-muted-foreground">
					Writing a change{piece.file && ` to ${piece.file}`}
				</p>
			);
		}
		const i = edits++;
		return (
			<Change
				// biome-ignore lint/suspicious/noArrayIndexKey: as above
				key={at}
				edit={piece}
				code={piece.file === null ? null : (files[piece.file] ?? null)}
				taken={taken?.has(`${n}/${i}`) ?? false}
				locked={locked}
				onApply={onApply && n !== null ? () => onApply(n, i, piece) : undefined}
			/>
		);
	});
}

function Change({
	edit,
	code,
	taken,
	locked,
	onApply,
}: {
	edit: Edit;
	/** The file as it is now. */
	code: string | null;
	taken: boolean;
	locked: boolean;
	onApply?: (() => void) | undefined;
}) {
	const fits = code !== null && applyEdit(code, edit) !== null;
	// Not after it was undone in the editor.
	const done = taken && code !== null && isIn(code, edit);
	const can = fits && !done && !locked;
	const name = edit.file ?? "a file that is not part of this drill";
	return (
		<figure className="my-3 min-w-0 rounded-lg border border-control">
			<figcaption className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-b px-4 py-2">
				<span className="font-semibold">Change to {name}</span>
				{onApply && (
					// One button all along, so that the focus is not lost.
					<Button
						variant="quiet"
						aria-disabled={!can}
						className="aria-disabled:opacity-60"
						onClick={() => can && onApply()}
					>
						{done ? "Applied" : taken ? "Apply again" : "Apply"}
					</Button>
				)}
				{!onApply && taken && <span>Applied</span>}
			</figcaption>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				aria-label={`Change to ${name}`}
				className="relative overflow-x-auto py-2 font-mono text-sm leading-relaxed"
			>
				{changedLines(edit.search, edit.replace).map(({ sign, text }, i) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: lines have no other identity and never move
						key={i}
						className={cn(
							"flex w-max min-w-full pr-4",
							sign === "+" && "bg-lichen",
							sign === "-" && "bg-sunken",
						)}
					>
						<span aria-hidden className="w-8 shrink-0 select-none text-center">
							{sign}
						</span>
						{sign !== " " && (
							<span className="sr-only">{sign === "+" ? "New:" : "Gone:"}</span>
						)}
						<code className="whitespace-pre">{text || " "}</code>
					</div>
				))}
			</section>
			{onApply && !fits && !taken && edit.file !== null && (
				<p className="border-t px-4 py-2 text-muted-foreground">
					These lines are not in your code any more, or more than once.
				</p>
			)}
		</figure>
	);
}
