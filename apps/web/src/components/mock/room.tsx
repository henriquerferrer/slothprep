import { type AnswerMeasures, measureAnswer } from "@slothprep/core/measure";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { RunKey } from "#/components/run-key";
import { TimeRuler } from "#/components/time-ruler";
import { Button, ErrorNote, inputClass, Tag } from "#/components/ui";
import { useArmed } from "#/lib/armed";
import { problemText } from "#/lib/page";
import {
	answerMock,
	finishMock,
	type PageMock,
	speakNext,
} from "#/server/mock";

type Phase = "speaking" | "answering" | "stuck" | "saving";

export function MockRoom({
	opened,
	names,
}: {
	opened: PageMock;
	names: string[];
}) {
	const navigate = useNavigate();
	const client = useQueryClient();
	const [mock, setMock] = useState(opened);
	const [phase, setPhase] = useState<Phase>(
		opened.turns.at(-1)?.answer === null ? "answering" : "speaking",
	);
	const [heard, setHeard] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [ending, setEnding] = useState(false);
	const draft = useDraft(mock.id, mock.turns.length);
	const box = useRef<HTMLTextAreaElement>(null);
	const armed = useArmed(ending);

	// Hanging up cuts the interviewer off, which is then not a failure.
	const ended = useRef(false);

	const end = useCallback(async () => {
		ended.current = true;
		setPhase("saving");
		setProblem(null);
		try {
			const session = await finishMock({ data: { id: opened.id } });
			await client.invalidateQueries({ queryKey: ["mock"] });
			await client.invalidateQueries({ queryKey: ["files"] });
			await (session
				? navigate({
						to: "/history/$id",
						params: { id: session },
						// Coming back here would only send on to there again.
						replace: true,
					})
				: navigate({ to: "/mock", replace: true }));
		} catch (e) {
			ended.current = false;
			setProblem(problemText(e));
			setPhase("stuck");
		}
	}, [client, navigate, opened.id]);

	const listen = useCallback(async () => {
		setPhase("speaking");
		setProblem(null);
		setHeard("");
		try {
			let words = "";
			for await (const part of await speakNext({ data: { id: opened.id } })) {
				words += part.text;
				setHeard(words);
				if (part.mock) {
					setMock(part.mock);
					if (part.mock.finishedAt) return end();
				}
			}
			if (!ended.current) setPhase("answering");
		} catch (e) {
			if (ended.current) return;
			setProblem(problemText(e));
			setPhase("stuck");
		}
	}, [end, opened.id]);

	const begun = useRef(false);
	useEffect(() => {
		if (begun.current) return;
		begun.current = true;
		if (opened.finishedAt) void end();
		else if (opened.turns.at(-1)?.answer !== null) void listen();
	}, [opened, end, listen]);

	useEffect(() => {
		if (phase === "answering") box.current?.focus();
	}, [phase]);

	async function send({ andEnd = false } = {}) {
		if (phase !== "answering" || !draft.text.trim()) return;
		setPhase("speaking");
		setProblem(null);
		setHeard("");
		try {
			setMock(
				await answerMock({
					data: {
						id: mock.id,
						turn: mock.turns.length - 1,
						text: draft.text,
						seconds: draft.seconds(),
					},
				}),
			);
			draft.clear();
		} catch (e) {
			setProblem(problemText(e));
			return setPhase("answering");
		}
		await (andEnd ? end() : listen());
	}

	const current = mock.turns.at(-1);
	const open = phase === "answering" && current?.answer === null;
	const asked = mock.turns.filter((t) => t.kind === "question").length;
	const past = mock.turns.filter((t) => t.answer !== null);

	return (
		<div className="grid gap-x-12 gap-y-8 pt-8 lg:grid-cols-[1fr_18rem]">
			<section aria-label="Interview" className="min-w-0">
				<p className="text-muted-foreground">
					{mock.setup.interviewer || "Interviewer"}
					{mock.setup.company && `, ${mock.setup.company}`}.{" "}
					{asked > 0 && `Question ${asked} of ${mock.setup.questions}`}
					{open && current.kind === "follow-up" && ", follow-up"}
				</p>
				<h1
					tabIndex={-1}
					aria-live="polite"
					aria-busy={phase === "speaking"}
					className="min-h-28 max-w-prose pt-2 pb-6 font-bold text-2xl leading-snug outline-none md:text-3xl md:leading-snug"
				>
					{open ? current.question : heard || <Listening phase={phase} />}
				</h1>
				{problem && (
					<div className="grid justify-items-start gap-3 pb-6">
						<ErrorNote>{problem}</ErrorNote>
						{phase === "stuck" && (
							<Button onClick={mock.finishedAt ? end : listen}>
								Try again
							</Button>
						)}
					</div>
				)}
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void send();
					}}
				>
					<label className="block font-semibold" htmlFor="answer">
						Your answer
					</label>
					<textarea
						id="answer"
						ref={box}
						rows={9}
						disabled={!open}
						maxLength={50_000}
						value={draft.text}
						onChange={(e) => draft.set(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
						}}
						className={`${inputClass} mt-1.5 text-lg leading-relaxed disabled:opacity-55`}
					/>
					<div className="flex flex-wrap items-center gap-3 pt-3">
						<Button type="submit" disabled={!open || !draft.text.trim()}>
							Send answer
						</Button>
						<span className="pointer-coarse:hidden text-muted-foreground text-sm">
							<RunKey /> sends it
						</span>
						<Button
							variant="plain"
							className="ml-auto"
							aria-expanded={ending}
							onClick={() => setEnding(!ending)}
						>
							End the interview
						</Button>
					</div>
					{ending && (
						<div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-clay border-l-4 bg-sunken px-4 py-3">
							<p>
								Your answers are saved and scored. You cannot go on with it.
							</p>
							<div className="flex flex-wrap gap-2">
								<Button
									variant="quiet"
									onClick={() => {
										setEnding(false);
										box.current?.focus();
									}}
								>
									Keep going
								</Button>
								{open && draft.text.trim() && (
									<Button
										disabled={!armed}
										onClick={() => send({ andEnd: true })}
									>
										Send this answer and end
									</Button>
								)}
								<Button
									variant="danger"
									disabled={!armed || phase === "saving"}
									onClick={end}
								>
									{open && draft.text.trim()
										? "End without this answer"
										: "End it now"}
								</Button>
							</div>
						</div>
					)}
				</form>
			</section>
			<Live
				text={draft.text}
				names={names}
				startedAt={open ? draft.startedAt : null}
			/>
			{past.length > 0 && (
				<details className="border-t lg:col-span-2">
					<summary className="flex min-h-11 cursor-pointer items-center font-semibold">
						What was said so far
					</summary>
					<ol className="grid gap-6 pb-6">
						{past.map((t, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: turns only grow
							<li key={i} className="max-w-prose">
								<p className="font-semibold">{t.question}</p>
								<p className="whitespace-pre-line pt-1">{t.answer}</p>
							</li>
						))}
					</ol>
				</details>
			)}
		</div>
	);
}

function Listening({ phase }: { phase: Phase }) {
	return (
		<span className="font-normal text-muted-foreground">
			{phase === "saving"
				? "Saving the interview"
				: phase === "speaking"
					? "The interviewer is thinking"
					: ""}
		</span>
	);
}

/** Counted here while typing, with the same code that counts for the score. */
function Live({
	text,
	names,
	startedAt,
}: {
	text: string;
	names: string[];
	startedAt: number | null;
}) {
	const [now, setNow] = useState<number | null>(null);
	useEffect(() => {
		if (startedAt === null) return setNow(null);
		const tick = () => setNow(Date.now());
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [startedAt]);
	const seconds =
		now !== null && startedAt !== null
			? Math.max(0, (now - startedAt) / 1000)
			: 0;
	const m = measureAnswer(text, { seconds, names });
	return (
		<section aria-label="This answer" className="grid content-start gap-5">
			<TimeRuler label="Time" seconds={seconds} />
			<p className="tabular">
				{m.words} words
				<span className="block text-muted-foreground">
					I {m.i}, we {m.we}
				</span>
			</p>
			<Found label="Fillers" counts={m.fillers} />
			<Found label="Hedges" counts={m.hedges} />
			{m.names.length > 0 && (
				<ErrorNote>
					You must not say {new Intl.ListFormat("en").format(m.names)}.
				</ErrorNote>
			)}
		</section>
	);
}

function Found({
	label,
	counts,
}: {
	label: string;
	counts: AnswerMeasures["fillers"];
}) {
	const entries = Object.entries(counts);
	if (entries.length === 0) return null;
	return (
		<div>
			<p className="pb-1 text-muted-foreground">{label}</p>
			<ul className="flex flex-wrap gap-1.5">
				{entries.map(([word, n]) => (
					<li key={word}>
						<Tag tone="due">
							<span>{word}</span>
							{n > 1 && ` ${n} times`}
						</Tag>
					</li>
				))}
			</ul>
		</div>
	);
}

/** The answer being typed and when its question was asked, kept over a reload. */
function useDraft(id: string, turn: number) {
	const key = `mock-${id}-${turn}`;
	const [state, setState] = useState({ text: "", startedAt: 0 });
	useEffect(() => {
		let saved = { text: "", startedAt: Date.now() };
		try {
			saved = JSON.parse(sessionStorage.getItem(key) ?? "null") ?? saved;
			sessionStorage.setItem(key, JSON.stringify(saved));
		} catch {
			// Storage can be off; the draft then lasts as long as the page.
		}
		setState(saved);
	}, [key]);
	return {
		text: state.text,
		startedAt: state.startedAt,
		seconds: () =>
			state.startedAt ? (Date.now() - state.startedAt) / 1000 : 0,
		set: (text: string) => {
			const next = { ...state, text };
			setState(next);
			try {
				sessionStorage.setItem(key, JSON.stringify(next));
			} catch {}
		},
		clear: () => {
			sessionStorage.removeItem(key);
			setState({ text: "", startedAt: 0 });
		},
	};
}
