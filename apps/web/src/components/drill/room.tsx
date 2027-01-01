import type { Attempt, Files } from "@slothprep/core/attempts";
import { clock } from "@slothprep/core/dates";
import type { CaseResult } from "@slothprep/core/drill-runner";
import type { PublicDrill } from "@slothprep/core/drills";
import { pythonLiteral } from "@slothprep/core/python-literal";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CodeEditor } from "#/components/code-editor";
import { Markdown } from "#/components/markdown";
import { Tabs } from "#/components/tabs";
import { TimeRuler } from "#/components/time-ruler";
import { Button, ErrorNote } from "#/components/ui";
import { openDraft, useDraftState } from "#/lib/draft";
import { problemText } from "#/lib/page";
import { runTests, stopAttempt } from "#/server/drills";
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

	const shown = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (last) shown.current?.scrollIntoView({ block: "nearest" });
	}, [last]);

	const refresh = () => client.invalidateQueries({ queryKey: ["drills"] });
	const run = useMutation({
		mutationFn: () => draft.send((data) => runTests({ data })),
		onSuccess: async ({ results }) => {
			if (!results) return;
			setLast(results);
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
	const go = () => {
		if (!run.isPending) run.mutate();
	};

	const level = drill.levels[attempt.level - 1];
	const justPassed = attempt.passed.at(-1);
	const seconds = useElapsed(attempt.levelStartedAt, now);
	if (!level) return null;

	return (
		<div data-wide className="lg:flex lg:h-dvh lg:flex-col lg:pb-0">
			<header className="grid items-end gap-x-10 gap-y-4 pt-6 pb-5 md:grid-cols-[1fr_minmax(16rem,28rem)]">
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
				<section
					aria-label="Brief"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
					tabIndex={0}
					className="relative min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pr-4"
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
							// Passing these tests ends the attempt, and later typing with it.
							readOnly={run.isPending && attempt.level === drill.levels.length}
							onRun={go}
						/>
					</Tabs>
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
						<Button onClick={go} disabled={run.isPending}>
							<Play aria-hidden />
							{run.isPending ? "Running" : "Run the tests"}
						</Button>
						<span className="text-muted-foreground text-sm max-lg:hidden">
							⌘ Enter. Press Escape, then Tab, to leave the editor.
						</span>
						<span className="ml-auto text-muted-foreground text-sm">
							{SAVING[saving]}
						</span>
						{stopping ? (
							<Button
								variant="danger"
								onClick={() => stop.mutate()}
								disabled={stop.isPending || run.isPending}
							>
								End this attempt
							</Button>
						) : (
							<Button variant="plain" onClick={() => setStopping(true)}>
								Stop here
							</Button>
						)}
					</div>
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
								Level {attempt.level} is open. Read it before you type.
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
		<details className="border-t">
			<summary className="flex min-h-11 cursor-pointer items-center font-semibold">
				{title}
			</summary>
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
