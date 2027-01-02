import { applyEdit, type Edit } from "@slothprep/core/ai-edit";
import type { Attempt, Files } from "@slothprep/core/attempts";
import { clock } from "@slothprep/core/dates";
import type { CaseResult } from "@slothprep/core/drill-runner";
import type { PublicDrill } from "@slothprep/core/drills";
import { pythonLiteral } from "@slothprep/core/python-literal";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CodeEditor, type EditorHandle } from "#/components/code-editor";
import { Markdown } from "#/components/markdown";
import { RunKey } from "#/components/run-key";
import { Tabs } from "#/components/tabs";
import { TimeRuler } from "#/components/time-ruler";
import { Button, ErrorNote, Opens } from "#/components/ui";
import { announce } from "#/lib/announce";
import { useArmed } from "#/lib/armed";
import { openDraft, useDraftState } from "#/lib/draft";
import { problemText } from "#/lib/page";
import { cn } from "#/lib/utils";
import { runTests, stopAttempt } from "#/server/drills";
import { AssistantPanel, useAssistant } from "./assistant";
import { Results } from "./results";

const SAVING = {
	typing: "",
	saved: "Saved",
	failed: "Not saved. Trying again. Keep this page open.",
	refused: "Not saved",
} as const;

export function DrillRoom({
	attempt,
	drill,
	files: opened,
	now,
}: {
	attempt: Attempt;
	drill: PublicDrill;
	files: Files;
	now: string;
}) {
	const client = useQueryClient();
	const [draft] = useState(() => openDraft(attempt.id, opened, attempt.draft));
	const saving = useDraftState(draft);
	const [file, setFile] = useState(Object.keys(opened)[0] ?? "");
	const [stopping, setStopping] = useState(false);
	const [last, setLast] = useState<CaseResult[] | null>(null);

	const [side, setSide] = useState("task");
	const [, redraw] = useReducer((n: number) => n + 1, 0);

	const shown = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (last) shown.current?.scrollIntoView({ block: "nearest" });
	}, [last]);

	const refresh = () => client.invalidateQueries({ queryKey: ["drills"] });
	const assistant = useAssistant({
		id: attempt.id,
		on: attempt.assisted ?? false,
		draft,
	});
	const run = useMutation({
		mutationFn: () => draft.send((data) => runTests({ data })),
		onSuccess: async ({ results }) => {
			if (!results) return;
			setLast(results);
			const passed = results.filter((r) => r.status === "passed").length;
			// A passed level says so itself, below.
			if (passed < results.length) {
				announce(`${passed} of ${results.length} tests pass`);
			}
			await refresh();
		},
	});
	const stop = useMutation({
		mutationFn: async () => {
			if (!(await draft.settle())) {
				throw new Error(
					"Your newest code is not saved yet, so the attempt is still open. It is being saved again. Then end the attempt.",
				);
			}
			await stopAttempt({ data: { id: attempt.id } });
		},
		onSuccess: refresh,
	});
	const editor = useRef<EditorHandle>(null);
	const lastLevel = attempt.level === drill.levels.length;
	// Passing these tests ends the attempt, and later typing with it.
	const locked = run.isPending && lastLevel;
	const apply = (n: number, i: number, edit: Edit) => {
		const path = edit.file;
		const next = path && applyEdit(draft.files[path] ?? "", edit);
		if (!path || next === null || locked) return;
		// The editor makes the change, so that it can be undone there.
		if (path !== file) flushSync(() => setFile(path));
		editor.current?.replace(next ?? "");
		announce(`Applied to ${path}`);
		draft.take(n, i);
		// The draft only says so when its state changes, and it may be unsaved
		// already. Until this is drawn, the change could be applied twice.
		redraw();
	};
	const go = () => {
		if (!run.isPending) run.mutate();
	};

	// Once for every time the server goes away, not at every new try.
	const away = useRef(false);
	useEffect(() => {
		if (saving === "failed" && !away.current) {
			away.current = true;
			announce("The newest code is not sent yet. It is being tried again.");
		}
		if (saving === "saved") away.current = false;
	}, [saving]);

	const armed = useArmed(stopping);
	const stopButton = useRef<HTMLButtonElement>(null);
	const keepGoing = () => {
		setStopping(false);
		stopButton.current?.focus();
	};

	// A new level starts at the top of its brief.
	const brief = useRef<HTMLElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the level changes
	useEffect(() => {
		if (brief.current) brief.current.scrollTop = 0;
		// Not away from a question that is being written.
		if (!(document.activeElement instanceof HTMLTextAreaElement)) {
			setSide("task");
		}
	}, [attempt.level]);

	const level = drill.levels[attempt.level - 1];
	const justPassed = attempt.passed.at(-1);
	const seconds = useElapsed(attempt.levelStartedAt, now);
	if (!level) return null;

	const task = (
		<section
			ref={brief}
			aria-label="Brief"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
			tabIndex={0}
			className={cn(
				"relative min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pr-4",
				attempt.assisted && "px-4 py-3 lg:h-full",
			)}
		>
			<h2 className="pb-2 font-bold text-xl">
				Level {attempt.level}: {level.title}
			</h2>
			<Markdown>{level.brief ?? ""}</Markdown>
			<Samples samples={level.samples} />
			{drill.levels.slice(0, attempt.level - 1).map((l, i) => (
				<Fold key={l.title} title={`Level ${i + 1}: ${l.title}`}>
					<Markdown>{l.brief ?? ""}</Markdown>
					<Samples samples={l.samples} />
				</Fold>
			))}
			{drill.support.map((f) => (
				<Fold key={f.path} title={`${f.path}, read only`}>
					<pre className="overflow-x-auto font-mono text-sm leading-relaxed">
						{f.text}
					</pre>
				</Fold>
			))}
		</section>
	);
	return (
		<div data-wide className="lg:flex lg:h-dvh lg:flex-col lg:pb-0">
			<header className="grid items-end gap-x-10 gap-y-4 pt-6 pb-5 lg:grid-cols-[minmax(18rem,1fr)_minmax(16rem,28rem)]">
				<div>
					<h1
						tabIndex={-1}
						className="font-bold text-2xl tracking-tight outline-none"
					>
						{drill.title}
					</h1>
					<p className="text-muted-foreground">
						Level {attempt.level} of {drill.levels.length}
					</p>
				</div>
				<div role="timer" aria-live="off">
					<TimeRuler
						label="This level"
						seconds={seconds}
						limit={level.minutes * 60}
						tick={60}
					/>
				</div>
			</header>
			<div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(20rem,2fr)_3fr] lg:grid-rows-[minmax(0,1fr)] lg:pb-6">
				{attempt.assisted ? (
					<Tabs
						label="Beside the code"
						tabs={[
							{ id: "task", label: "Task" },
							{ id: "assistant", label: "Assistant" },
						]}
						value={side}
						onChange={setSide}
						className="flex min-w-0 flex-col lg:min-h-0"
					>
						{side === "task" ? (
							task
						) : (
							<AssistantPanel
								assistant={assistant}
								files={draft.files}
								taken={draft.taken}
								locked={locked}
								onApply={apply}
							/>
						)}
					</Tabs>
				) : (
					task
				)}
				<div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
					<Tabs
						label="Files"
						tabs={Object.keys(opened).map((f) => ({ id: f, label: f }))}
						value={file}
						onChange={setFile}
						className="flex h-[60dvh] min-h-64 flex-col lg:h-auto lg:flex-1 lg:shrink-0"
					>
						<CodeEditor
							name={file}
							value={draft.files[file] ?? ""}
							onChange={(text) => draft.edit(file, text)}
							readOnly={locked}
							handle={editor}
							onRun={go}
						/>
					</Tabs>
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
						<Button
							onClick={go}
							// Not `disabled`, which would throw focus off the button.
							aria-disabled={run.isPending}
						>
							<Play aria-hidden />
							{run.isPending ? "Running" : "Run the tests"}
						</Button>
						<span className="pointer-coarse:hidden text-muted-foreground text-sm">
							<RunKey /> runs them. Press Escape, then Tab, to leave the editor.
						</span>
						<span className="ml-auto text-muted-foreground text-sm">
							{SAVING[saving]}
						</span>
						<Button
							variant="plain"
							aria-expanded={stopping}
							ref={stopButton}
							onClick={() => setStopping(!stopping)}
						>
							Stop here
						</Button>
					</div>
					{stopping && (
						<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-clay border-l-4 bg-sunken px-4 py-3">
							<p>
								You then see a solution, and cannot go on with this attempt.
							</p>
							<div className="flex flex-wrap gap-2">
								<Button variant="quiet" onClick={keepGoing}>
									Keep going
								</Button>
								<Button
									variant="danger"
									onClick={() => stop.mutate()}
									disabled={!armed || stop.isPending || run.isPending}
								>
									End this attempt
								</Button>
							</div>
						</div>
					)}
					{saving === "refused" && (
						<div className="grid justify-items-start gap-3">
							<ErrorNote>{draft.refusal}</ErrorNote>
							<Button variant="quiet" onClick={() => window.location.reload()}>
								Use the newest code
							</Button>
						</div>
					)}
					{(run.error ?? stop.error) && saving !== "refused" && (
						<ErrorNote>{problemText(run.error ?? stop.error)}</ErrorNote>
					)}
					<div role="status">
						{last && justPassed && last.every((r) => r.status === "passed") && (
							<p className="rounded-lg bg-lichen px-4 py-3">
								<strong>
									Level {justPassed.level} passed in {clock(justPassed.seconds)}
									.
								</strong>{" "}
								Level {attempt.level} is open.{" "}
								<button
									type="button"
									className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4 lg:hidden"
									onClick={() => {
										flushSync(() => setSide("task"));
										brief.current?.scrollIntoView();
										brief.current?.focus({ preventScroll: true });
									}}
								>
									Read it before you type
								</button>
								<span className="max-lg:hidden">Read it before you type.</span>
							</p>
						)}
					</div>
					{last && (
						<div ref={shown} className="scroll-mb-24 lg:shrink-0">
							<Results results={last} />
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

function Samples({
	samples,
}: {
	samples: PublicDrill["levels"][0]["samples"];
}) {
	return samples.map((s) => (
		<figure key={s.name} className="py-4">
			<figcaption className="pb-2 font-semibold">Example: {s.name}</figcaption>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				aria-label={`Example: ${s.name}`}
				className="overflow-x-auto rounded-lg bg-sunken p-3"
			>
				<table className="w-full font-mono text-sm">
					<thead className="sr-only">
						<tr>
							<th>Command</th>
							<th>Result</th>
						</tr>
					</thead>
					<tbody>
						{s.commands.map((c, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
							<tr key={i} className="align-top">
								<td className="py-0.5 pr-6">{pythonLiteral(c, 240)}</td>
								<td className="py-0.5 text-canopy">
									{pythonLiteral(s.expected[i], 240)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</section>
		</figure>
	));
}

function Fold({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<details className="group border-t">
			<Opens>{title}</Opens>
			<div className="pb-4">{children}</div>
		</details>
	);
}

/** Seconds since a moment on the server's clock, counted on this one. */
function useElapsed(since: string, now: string) {
	const offset = useRef<number | null>(null);
	const [at, setAt] = useState(() => Date.parse(now));
	useEffect(() => {
		offset.current = Date.parse(now) - Date.now();
		const tick = () => setAt(Date.now() + (offset.current ?? 0));
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [now]);
	return Math.max(0, (at - Date.parse(since)) / 1000);
}
