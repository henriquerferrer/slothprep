import { type AnswerMeasures, measureAnswer } from "@slothprep/core/measure";
import { type Said, secondsWith } from "@slothprep/core/spoken";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Listening } from "#/components/listening";
import { RunKey } from "#/components/run-key";
import { TimeRuler } from "#/components/time-ruler";
import { Button, ErrorNote, inputClass, Opens, Tag } from "#/components/ui";
import { useArmed } from "#/lib/armed";
import { openSpeaker } from "#/lib/audio/speaker";
import { useMicrophone } from "#/lib/audio/use-microphone";
import { problemText } from "#/lib/page";
import { remember, useRemembered } from "#/lib/remembered";
import {
	answerMock,
	finishMock,
	type PageMock,
	speakNext,
} from "#/server/mock";

type Phase = "speaking" | "answering" | "stuck" | "saving";

const NO_SOUND =
	"The browser played no sound, so read the question here. Check that this tab is allowed to play sound; the next question is tried out loud again.";

export function MockRoom({
	opened,
	names,
	voice,
}: {
	opened: PageMock;
	names: string[];
	/** The speech program is installed. */
	voice: boolean;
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

	// Out loud: the question is played, then the microphone writes the answer
	// into the same box that typing does. Either can take over from the other.
	const [outLoud, setOutLoud] = useState(
		() =>
			voice &&
			opened.delivery === "spoken" &&
			// After a reload, browsers allow no sound before a click.
			typeof navigator !== "undefined" &&
			Boolean(navigator.userActivation?.hasBeenActive),
	);
	const speaker = useRef<ReturnType<typeof openSpeaker> | null>(null);
	useEffect(
		() => () => {
			speaker.current?.close();
			speaker.current = null;
		},
		[],
	);
	const [unheard, setUnheard] = useState<string | null>(null);
	const sends = useRemembered("mock-sends-itself");
	const [ownChoice, setOwnChoice] = useState<boolean | null>(null);
	const sendsItself = ownChoice ?? sends !== "no";
	/** What the end of the answer leads to. */
	const then = useRef<"send" | "check">("send");
	const mic = useMicrophone({
		hold: () => !outLoud || !sendsItself,
		// While it goes back and forth. Some browsers ask again each time.
		stay: () => outLoud && then.current === "send",
		onSaid: (said) => draft.say(said),
		onOver: (said) => {
			if (then.current === "send" && said.text.trim())
				return void send({ said });
			mic.close();
			box.current?.focus();
			if (!said.text.trim()) {
				setProblem(
					"Nothing was heard. Use the microphone again, or type your answer.",
				);
			}
		},
	});
	const recording = mic.state !== "off";
	const talk = () => {
		// In a typed interview it is for this one answer.
		if (opened.delivery === "spoken") setOutLoud(true);
		then.current = "send";
		setProblem(null);
		void mic.start({ text: draft.text, seconds: draft.spoken });
	};
	const talkNow = useRef(talk);
	talkNow.current = talk;

	// Hanging up cuts the interviewer off, which is then not a failure.
	const ended = useRef(false);

	const end = useCallback(async () => {
		ended.current = true;
		speaker.current?.stop();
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
		setUnheard(null);
		setHeard("");
		try {
			let words = "";
			let next: PageMock | null = null;
			let aloud = aloudNow.current;
			if (aloud) {
				speaker.current ??= openSpeaker();
				aloud = await speaker.current.ready();
				if (!aloud) setUnheard(NO_SOUND);
			}
			for await (const part of await speakNext({
				data: { id: opened.id, aloud },
			})) {
				words += part.text;
				setHeard(words);
				if (part.sound) speaker.current?.play(part.sound);
				if (part.problem) setUnheard(part.problem);
				next = part.mock ?? next;
			}
			if ((await speaker.current?.done()) === false) setUnheard(NO_SOUND);
			if (next) setMock(next);
			if (ended.current) return;
			if (next?.finishedAt) return end();
			setPhase("answering");
		} catch (e) {
			if (ended.current) return;
			setProblem(problemText(e));
			setPhase("stuck");
		}
	}, [end, opened.id]);

	const aloudNow = useRef(outLoud);
	aloudNow.current = outLoud;
	const begun = useRef(false);
	useEffect(() => {
		if (begun.current) return;
		begun.current = true;
		if (opened.finishedAt) void end();
		else if (opened.turns.at(-1)?.answer !== null) void listen();
	}, [opened, end, listen]);

	const done = useRef<HTMLButtonElement>(null);
	/** After an answer could not be sent, it waits for a button. */
	const waits = useRef(false);
	const deciding = useRef(ending);
	deciding.current = ending;
	const { ready } = draft;
	const { close } = mic;
	const recordingNow = useRef(recording);
	recordingNow.current = recording;
	useEffect(() => {
		// Nothing is recorded while someone decides whether to end.
		if (phase !== "answering" || !ready || deciding.current) return;
		if (aloudNow.current && !waits.current) talkNow.current();
		else {
			close();
			box.current?.focus();
		}
		waits.current = false;
	}, [phase, ready, close]);
	// Only between two answers it stays open without listening.
	useEffect(() => {
		if (phase === "stuck" || (ending && !recordingNow.current)) close();
	}, [phase, ending, close]);
	const heading = useRef<HTMLHeadingElement>(null);
	const waiting = mic.state === "listening";
	useEffect(() => {
		// So the space bar ends the answer. A new page puts the focus on the
		// question, which nobody did by hand.
		const at = document.activeElement;
		if (waiting && (at === document.body || at === heading.current)) {
			done.current?.focus();
		}
	}, [waiting]);
	const { cancel } = mic;
	useEffect(() => {
		if (phase === "saving") cancel();
	}, [phase, cancel]);
	// Typed from here on, until the microphone is asked for again.
	const { problem: deaf } = mic;
	useEffect(() => {
		if (!deaf) return;
		setOutLoud(false);
		aloudNow.current = false;
		box.current?.focus();
	}, [deaf]);

	async function send({
		andEnd = false,
		said = { text: draft.text, seconds: draft.spoken },
	}: {
		andEnd?: boolean;
		said?: Said;
	} = {}) {
		if (phase !== "answering" || !said.text.trim()) return;
		setPhase("speaking");
		setProblem(null);
		setHeard("");
		try {
			setMock(
				await answerMock({
					data: {
						id: mock.id,
						turn: mock.turns.length - 1,
						text: said.text,
						seconds: said.seconds ?? draft.seconds(),
						spoken: said.seconds !== null,
					},
				}),
			);
			draft.clear();
		} catch (e) {
			setProblem(problemText(e));
			waits.current = true;
			return setPhase("answering");
		}
		await (andEnd ? end() : listen());
	}

	const finish = (how: "send" | "check") => {
		then.current = how;
		mic.stop();
	};
	const typeFromNowOn = () => {
		setOutLoud(false);
		aloudNow.current = false;
		// She is cut off, and the box opens.
		speaker.current?.stop();
		if (mic.state === "listening") return finish("check");
		if (mic.state !== "writing") mic.cancel();
		mic.close();
		box.current?.focus();
	};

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
					ref={heading}
					tabIndex={-1}
					// Not both voices at once.
					aria-live={outLoud && !unheard ? "off" : "polite"}
					aria-busy={phase === "speaking"}
					className="min-h-28 max-w-prose pt-2 pb-6 font-bold text-2xl leading-snug outline-none md:text-3xl md:leading-snug"
				>
					{open ? current.question : heard || <Waiting phase={phase} />}
				</h1>
				{(mic.problem ?? unheard) && (
					<div className="pb-6">
						<ErrorNote>{mic.problem ?? unheard}</ErrorNote>
					</div>
				)}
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
						readOnly={recording}
						maxLength={50_000}
						value={draft.text}
						onChange={(e) => draft.set(e.target.value)}
						onKeyDown={(e) => {
							if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
							if (recording) finish("send");
							else void send();
						}}
						className={`${inputClass} mt-1.5 text-lg leading-relaxed disabled:opacity-55`}
					/>
					{recording && mic.state !== "off" && (
						<Listening state={mic.state} level={mic.level} />
					)}
					<div className="flex flex-wrap items-center gap-3 pt-3">
						{recording ? (
							<>
								<Button
									ref={done}
									disabled={mic.state === "writing"}
									onClick={() => finish("send")}
								>
									I am done
								</Button>
								<Button
									variant="quiet"
									disabled={mic.state === "writing"}
									onClick={() => finish("check")}
								>
									Stop and check the text
								</Button>
							</>
						) : outLoud && phase === "speaking" ? (
							heard && (
								<Button variant="quiet" onClick={() => speaker.current?.stop()}>
									Answer now
								</Button>
							)
						) : (
							<>
								<Button type="submit" disabled={!open || !draft.text.trim()}>
									Send answer
								</Button>
								{voice && open && (
									<Button variant="quiet" onClick={talk}>
										Use the microphone
									</Button>
								)}
								<span className="pointer-coarse:hidden text-muted-foreground text-sm">
									<RunKey /> sends it
								</span>
							</>
						)}
						<Button
							variant="plain"
							className="ml-auto"
							aria-expanded={ending}
							onClick={() => {
								// Silence while deciding must not send the answer.
								if (recording) finish("check");
								setEnding(!ending);
							}}
						>
							End the interview
						</Button>
					</div>
					{outLoud && (
						<div className="flex flex-wrap items-center gap-x-4">
							<label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5">
								<input
									type="checkbox"
									checked={sendsItself}
									onChange={(e) => {
										setOwnChoice(e.target.checked);
										remember(
											"mock-sends-itself",
											e.target.checked ? "yes" : "no",
										);
									}}
									className="size-5 accent-canopy"
								/>
								Send when I stop talking
							</label>
							<Button variant="plain" onClick={typeFromNowOn}>
								Type from now on
							</Button>
						</div>
					)}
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
										if (outLoud && open && !recording) talk();
										else box.current?.focus();
									}}
								>
									Keep going
								</Button>
								{open && draft.text.trim() && (
									<Button
										disabled={!armed || recording}
										onClick={() => send({ andEnd: true })}
									>
										Send this answer and end
									</Button>
								)}
								<Button
									variant="danger"
									disabled={!armed || recording || phase === "saving"}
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
				spoken={open ? (mic.seconds ?? draft.spoken) : null}
			/>
			{past.length > 0 && (
				<details className="group border-t lg:col-span-2">
					<Opens>What was said so far</Opens>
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

function Waiting({ phase }: { phase: Phase }) {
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
	spoken,
}: {
	text: string;
	names: string[];
	startedAt: number | null;
	/** Seconds from the first word to the last, when it was said. */
	spoken: number | null;
}) {
	const [now, setNow] = useState<number | null>(null);
	useEffect(() => {
		if (startedAt === null) return setNow(null);
		const tick = () => setNow(Date.now());
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [startedAt]);
	const typed =
		now !== null && startedAt !== null
			? Math.max(0, (now - startedAt) / 1000)
			: 0;
	const seconds = spoken ?? typed;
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

const NOTHING: Said = { text: "", seconds: null };
/** `said` is what the microphone wrote, before any correction. */
const EMPTY = { text: "", startedAt: 0, said: NOTHING };

/** The answer being given and when its question was asked, kept over a reload. */
function useDraft(id: string, turn: number) {
	const key = `mock-${id}-${turn}`;
	const [{ of, state }, hold] = useState({ of: "", state: EMPTY });
	const setState = (next: typeof EMPTY) => hold({ of: key, state: next });
	useEffect(() => {
		let saved = { ...EMPTY, startedAt: Date.now() };
		try {
			saved = {
				...saved,
				...JSON.parse(sessionStorage.getItem(key) ?? "{}"),
			};
			sessionStorage.setItem(key, JSON.stringify(saved));
		} catch {
			// Storage can be off; the draft then lasts as long as the page.
		}
		hold({ of: key, state: saved });
	}, [key]);
	const change = (part: Partial<typeof EMPTY>) => {
		const next = { ...state, ...part };
		setState(next);
		try {
			sessionStorage.setItem(key, JSON.stringify(next));
		} catch {}
	};
	return {
		/** What was kept for this question has been looked up. */
		ready: of === key,
		text: state.text,
		spoken: secondsWith(state.said, state.text),
		startedAt: state.startedAt,
		seconds: () =>
			state.startedAt ? (Date.now() - state.startedAt) / 1000 : 0,
		/** Typed, or a correction of what was said. */
		set: (text: string) =>
			change({ text, ...(!text.trim() && { said: NOTHING }) }),
		say: (said: Said) => change({ text: said.text, said }),
		clear: () => {
			sessionStorage.removeItem(key);
			setState(EMPTY);
		},
	};
}
