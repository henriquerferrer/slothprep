import { speakingSeconds } from "@slothprep/core/measure";
import { bySlide, type SlideMark } from "@slothprep/core/spoken";
import { interruptAfter, type TalkPart } from "@slothprep/core/talk-setup";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Listening } from "#/components/listening";
import { TimeRuler } from "#/components/time-ruler";
import { Button, ErrorNote, Field, inputClass, Opens } from "#/components/ui";
import { announce } from "#/lib/announce";
import { openSpeaker } from "#/lib/audio/speaker";
import { useMicrophone } from "#/lib/audio/use-microphone";
import { problemText } from "#/lib/page";
import { forgetStored, useStored } from "#/lib/stored";
import { saidSomething, type TalkSetup, talkDraftKey } from "#/lib/talk-draft";
import { askPanel, type PageDeck, saveTalk } from "#/server/talks";
import { sayAloud } from "#/server/voice";
import { SlideView } from "./slide";

/** A second press of "Next slide" lands on the button that ends the talk. */
const DOUBLE_PRESS_MS = 600;

/** Leaving waits this long for the last words to be written down. */
const LAST_WORDS_MS = 15_000;

interface Kept {
	deck: string;
	setup: TalkSetup;
	startedAt: string;
	/** As they were when it began, whatever happens to the file. */
	slides: PageDeck["slides"];
	slide: number;
	/** Said so far, and every answer to the panel. */
	parts: TalkPart[];
	/** What was typed to each slide. */
	typed: Record<number, string>;
	/** Typed rather than said, until the microphone is asked for. */
	typing: boolean;
	/** Slides the panel has already cut in on, or tried to. */
	asked: number[];
	question: string | null;
	/** The slide it is about. */
	about: number;
	answer: string;
	answerSeconds: number | null;
	stage: "talk" | "questions" | "over";
	/** Questions asked when the talk was over. */
	late: number;
}

/** A talk from the first slide to the last answer. */
export function TalkRoom({
	run,
	deck,
	setup,
}: {
	run: string;
	deck: Pick<PageDeck, "id" | "slides" | "voice">;
	setup: TalkSetup;
}) {
	const navigate = useNavigate();
	const initial = (): Kept => ({
		deck: deck.id,
		setup,
		startedAt: new Date().toISOString(),
		slides: deck.slides,
		slide: 0,
		parts: [],
		typed: {},
		typing: !deck.voice,
		asked: [],
		question: null,
		about: 0,
		answer: "",
		answerSeconds: null,
		stage: "talk",
		late: 0,
	});
	const key = talkDraftKey(run);
	const [kept, keep] = useStored<Kept>(key, initial, "browser");
	const slides = kept?.slides ?? deck.slides;
	// What is true right now, for code that waited for something.
	const now = useRef(kept);
	now.current = kept;
	const set = useCallback(
		(part: Partial<Kept>) => {
			if (now.current) now.current = { ...now.current, ...part };
			keep(part);
		},
		[keep],
	);

	// Speech can have been removed since.
	const typing = !deck.voice || (kept?.typing ?? true);
	const [busy, setBusy] = useState<"asking" | "saving" | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	// The microphone runs over several slides; marks say when each was shown.
	const marks = useRef<SlideMark[]>([]);
	const before = useRef<TalkPart[]>([]);
	const mic = useMicrophone({
		hold: () => true,
		// It goes back and forth with the panel until the last answer.
		stay: () => aloudNow.current && now.current?.stage !== "over",
		onSaid: (said) => {
			if (now.current?.question == null) return;
			set({ answer: said.text, answerSeconds: said.seconds });
		},
		onHeard: ({ words }) => {
			if (now.current?.question !== null) return;
			const last = marks.current.at(-1)?.at ?? 0;
			const until = Math.max(last, clockNow.current());
			set({
				parts: [
					...before.current,
					...bySlide(words, marks.current, until).map((p) => ({
						...p,
						question: null,
					})),
				],
			});
		},
		onOver: () => {},
	});
	const clockNow = useRef(mic.at);
	clockNow.current = mic.at;
	const recording = mic.state !== "off";

	// Something else can only begin once the last words are written down.
	const waiting = useRef<(() => void)[]>([]);
	const isOff = useRef(true);
	isOff.current = !recording;
	useEffect(() => {
		if (mic.state !== "off") return;
		for (const go of waiting.current.splice(0)) go();
	}, [mic.state]);
	const { stop } = mic;
	const quiet = useCallback(async () => {
		if (isOff.current) return;
		await new Promise<void>((go) => {
			waiting.current.push(go);
			stop();
		});
	}, [stop]);

	// What was said so far is kept, but the last words are still on their way.
	useBlocker({
		shouldBlockFn: async () => {
			await Promise.race([
				quiet(),
				new Promise((go) => setTimeout(go, LAST_WORDS_MS)),
			]);
			return false;
		},
		enableBeforeUnload: () => !isOff.current,
	});

	const aloud = deck.voice && !typing;
	const aloudNow = useRef(aloud);
	aloudNow.current = aloud;
	const talk = () => {
		const k = now.current;
		if (!k || recording) return;
		if (k.question !== null) {
			void mic.start({ text: k.answer, seconds: k.answerSeconds });
			return;
		}
		before.current = k.parts;
		marks.current = [{ slide: k.slide, at: 0 }];
		void mic.start();
	};
	const talkNow = useRef(talk);
	talkNow.current = talk;

	const speaker = useRef<ReturnType<typeof openSpeaker> | null>(null);
	const here = useRef(true);
	useEffect(() => {
		here.current = true;
		return () => {
			here.current = false;
			speaker.current?.close();
			speaker.current = null;
		};
	}, []);

	/** Typed text counts where it was typed, after what was said. */
	const all = (k: Kept): TalkPart[] => [
		...k.parts,
		...Object.entries(k.typed)
			.filter(([, text]) => text.trim())
			.map(([slide, text]) => ({
				slide: Number(slide),
				text,
				seconds: null,
				question: null,
			})),
	];
	const allNow = useRef(all);
	allNow.current = all;

	const room = useRef<HTMLElement>(null);
	const ask = async (slide: number, ended: boolean) => {
		const k = now.current;
		if (!k) return;
		setBusy("asking");
		setProblem(null);
		try {
			const question = await askPanel({
				data: {
					slides,
					audience: setup.audience,
					parts: allNow.current(k),
					slide,
					ended,
				},
			});
			if (!here.current) return;
			await quiet();
			if (!here.current) return;
			// It came after the talk was sent off, or after going back to it.
			if (now.current?.stage !== (ended ? "questions" : "talk")) return;
			// The same talk in another tab was faster.
			if (now.current.question !== null || now.current.late !== k.late) return;
			set({
				question,
				about: slide,
				answer: "",
				answerSeconds: null,
				...(ended && { late: k.late + 1 }),
			});
			announce(`The panel asks: ${question}`);
			if (aloudNow.current) {
				speaker.current ??= openSpeaker();
				if (await speaker.current.ready()) {
					try {
						for await (const sound of await sayAloud({
							data: { text: question, speaker: run },
						})) {
							if (!here.current) return;
							speaker.current?.play(sound);
						}
						await speaker.current?.done();
					} catch {
						// The question can be read.
					}
				}
				if (here.current && now.current?.question === question) {
					talkNow.current();
				}
			}
		} catch (e) {
			if (here.current) setProblem(problemText(e));
		} finally {
			if (here.current) setBusy(null);
		}
	};
	const askNow = useRef(ask);
	askNow.current = ask;

	const [settling, setSettling] = useState(false);
	const shownSlide = kept?.slide;
	// biome-ignore lint/correctness/useExhaustiveDependencies: begins anew with every slide
	useEffect(() => {
		const done = setTimeout(() => setSettling(false), DOUBLE_PRESS_MS);
		return () => clearTimeout(done);
	}, [shownSlide]);
	const cutsIn = interruptAfter(slides.length, setup.during);
	const show = (to: number) => {
		const k = now.current;
		if (k?.stage !== "talk" || k.question !== null) return;
		if (to < 0 || to >= slides.length || to === k.slide) return;
		if (recording) marks.current.push({ slide: to, at: mic.at() });
		const left = k.slide;
		const cutIn =
			to > left && cutsIn.includes(left) && !k.asked.includes(left) && !busy;
		setSettling(true);
		set({ slide: to, ...(cutIn && { asked: [...k.asked, left] }) });
		announce(`Slide ${to + 1}: ${slides[to]?.title}`);
		if (cutIn) void ask(left, false);
	};
	const showNow = useRef(show);
	showNow.current = show;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const at = e.target as HTMLElement;
			if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			// Wide code and tables are scrolled with the arrows. A clicker sends
			// other keys, and those always work.
			const box = at.closest?.('[tabindex="0"]');
			const scrolls = box && box.scrollWidth > box.clientWidth;
			if (scrolls && e.key.startsWith("Arrow")) return;
			// What a clicker sends.
			const step = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[
				e.key
			];
			if (!step) return;
			e.preventDefault();
			showNow.current((now.current?.slide ?? 0) + step);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const answered = async () => {
		const again = recording || (aloud && kept?.stage === "talk");
		speaker.current?.stop();
		await quiet();
		const k = now.current;
		if (!k || k.question === null) return;
		set({
			parts: [
				...k.parts,
				{
					slide: k.about,
					text: k.answer.trim(),
					seconds: k.answerSeconds,
					question: k.question,
				},
			],
			question: null,
			answer: "",
			answerSeconds: null,
		});
		if (k.stage === "talk" && again) talkNow.current();
	};

	/** The last slide again. A question without an answer is not counted. */
	const back = async () => {
		speaker.current?.stop();
		await quiet();
		const k = now.current;
		if (k?.stage !== "questions") return;
		setProblem(null);
		const text = k.answer.trim();
		const open = k.question !== null && !text;
		set({
			stage: "talk",
			late: Math.max(0, k.late - (open ? 1 : 0)),
			...(k.question !== null &&
				text && {
					parts: [
						...k.parts,
						{
							slide: k.about,
							text,
							seconds: k.answerSeconds,
							question: k.question,
						},
					],
				}),
			question: null,
			answer: "",
			answerSeconds: null,
		});
	};

	const endTalk = async () => {
		await quiet();
		setProblem(null);
		set({ stage: "questions" });
	};

	// The time for questions: one after the other, then the talk is kept.
	const stage = kept?.stage;
	const question = kept?.question ?? null;
	const asksLeft = setup.after - (kept?.late ?? 0);
	// The button that had the focus is gone when the page changes to a
	// question and back.
	const place = kept && `${stage} ${question}`;
	const lastPlace = useRef(place);
	useEffect(() => {
		const before = lastPlace.current;
		lastPlace.current = place;
		if (before && place && before !== place) {
			room.current?.querySelector("h1")?.focus();
		}
	}, [place]);
	useEffect(() => {
		if (stage !== "questions" || question !== null || busy || problem) return;
		if (asksLeft > 0) void askNow.current(now.current?.slide ?? 0, true);
		else set({ stage: "over" });
	}, [stage, question, busy, problem, asksLeft, set]);

	const save = async () => {
		const k = now.current;
		if (!k) return;
		setBusy("saving");
		setProblem(null);
		try {
			await saveTalk({
				data: {
					id: run,
					deck: deck.id,
					minutes: setup.minutes,
					audience: setup.audience,
					slides,
					parts: allNow.current(k),
				},
			});
			forgetStored(key, "browser");
			await navigate({
				to: "/present/report/$talk",
				params: { talk: run },
				replace: true,
			});
		} catch (e) {
			setProblem(problemText(e));
			setBusy(null);
		}
	};
	const saveNow = useRef(save);
	saveNow.current = save;
	const saved = useRef(false);
	useEffect(() => {
		if (stage !== "over" || saved.current) return;
		saved.current = true;
		void saveNow.current();
	}, [stage]);

	const box = useRef<HTMLTextAreaElement>(null);
	const { problem: deaf } = mic;
	useEffect(() => {
		if (deaf) set({ typing: true });
	}, [deaf, set]);

	if (!kept) return <p className="pt-12 text-muted-foreground">Opening</p>;
	const slide = slides[kept.slide] ?? slides[0];
	if (!slide) return null;
	const next = slides[kept.slide + 1];
	const given = all(kept).filter((p) => p.question === null);
	const seconds = given.reduce(
		(n, p) => n + (p.seconds ?? speakingSeconds(p.text)),
		0,
	);
	const talking = kept.stage === "talk";
	const nothingYet = !given.some((p) => p.text.trim() || (p.seconds ?? 0) > 0);

	return (
		<div className="grid gap-x-12 gap-y-8 pt-8 lg:grid-cols-[1fr_18rem]">
			<section ref={room} aria-label="Talk" className="min-w-0">
				{question !== null ? (
					<div className="pb-8">
						<p className="text-muted-foreground">
							{talking ? `The panel, on slide ${kept.about + 1}` : "The panel"}
						</p>
						<h1
							tabIndex={-1}
							className="max-w-prose pt-2 pb-6 font-bold text-2xl leading-snug outline-none md:text-3xl md:leading-snug"
						>
							{question}
						</h1>
						<Field label="Your answer">
							<textarea
								ref={box}
								rows={6}
								maxLength={50_000}
								readOnly={recording}
								value={kept.answer}
								onChange={(e) => {
									const answer = e.target.value;
									set({
										answer,
										...(!answer.trim() && { answerSeconds: null }),
									});
								}}
								className={`${inputClass} text-lg leading-relaxed`}
							/>
						</Field>
					</div>
				) : talking ? (
					<SlideView slide={slide} level="h1" large />
				) : (
					<h1
						tabIndex={-1}
						className="max-w-prose pb-6 font-bold text-2xl outline-none md:text-3xl"
					>
						{problem
							? "Your talk is still here"
							: busy === "saving" || kept.stage === "over"
								? "Saving your talk"
								: "The panel is thinking of a question"}
					</h1>
				)}

				{talking && question === null && typing && (
					<div className="pt-6">
						<Field
							label="What you say to this slide"
							hint="Say it out loud first, then type it as you said it."
						>
							<textarea
								rows={5}
								maxLength={50_000}
								value={kept.typed[kept.slide] ?? ""}
								onChange={(e) =>
									set({
										typed: { ...kept.typed, [kept.slide]: e.target.value },
									})
								}
								className={`${inputClass} text-lg leading-relaxed`}
							/>
						</Field>
					</div>
				)}
				{mic.state !== "off" && (
					<div className="pt-3">
						<Listening state={mic.state} level={mic.level} />
					</div>
				)}
				{(mic.problem || problem) && (
					<div className="grid justify-items-start gap-3 pt-4">
						{mic.problem && <ErrorNote>{mic.problem}</ErrorNote>}
						{problem && (
							<ErrorNote>
								{talking ? `The panel could not ask. ${problem}` : problem}
							</ErrorNote>
						)}
						{problem && kept.stage === "questions" && (
							<div className="flex flex-wrap gap-3">
								<Button onClick={() => setProblem(null)}>Try again</Button>
								<Button
									variant="quiet"
									onClick={() => {
										setProblem(null);
										set({ late: setup.after });
									}}
								>
									Finish without more questions
								</Button>
								<Button variant="plain" onClick={back}>
									Back to the slides
								</Button>
							</div>
						)}
						{problem && kept.stage === "over" && (
							<Button onClick={save}>Save the talk</Button>
						)}
					</div>
				)}

				{question !== null ? (
					<div className="flex flex-wrap items-center gap-3">
						<Button
							disabled={mic.state === "writing" || mic.state === "starting"}
							onClick={answered}
						>
							{talking
								? "Go on with the talk"
								: asksLeft > 0
									? "Next question"
									: "Finish"}
						</Button>
						{aloud && !recording && (
							<Button variant="quiet" onClick={talk}>
								Use the microphone
							</Button>
						)}
						{!talking && (
							<Button
								variant="plain"
								disabled={mic.state === "writing"}
								onClick={back}
							>
								Back to the slides
							</Button>
						)}
					</div>
				) : kept.stage === "questions" ? (
					!problem && (
						<Button variant="plain" onClick={back}>
							Back to the slides
						</Button>
					)
				) : (
					talking && (
						<div className="flex flex-wrap items-center gap-3 pt-5">
							{aloud && !recording && (
								<Button onClick={talk}>
									{nothingYet ? "Start talking" : "Go on talking"}
								</Button>
							)}
							<Button
								variant="quiet"
								disabled={kept.slide === 0}
								onClick={() => show(kept.slide - 1)}
							>
								<ChevronLeft aria-hidden />
								Back
							</Button>
							{next ? (
								<Button
									variant={aloud && !recording ? "quiet" : "primary"}
									onClick={() => show(kept.slide + 1)}
								>
									Next slide
									<ChevronRight aria-hidden />
								</Button>
							) : (
								<Button
									disabled={nothingYet || mic.state === "writing"}
									onKeyDown={(e) => {
										// The key is still held down from "Next slide".
										if (e.repeat && e.key !== "Tab") e.preventDefault();
									}}
									aria-disabled={settling}
									onClick={() => {
										if (!settling) void endTalk();
									}}
								>
									{setup.after > 0 ? "Take questions" : "End the talk"}
								</Button>
							)}
							{next && saidSomething(kept) && (
								<Button
									variant="plain"
									disabled={mic.state === "writing"}
									onClick={endTalk}
								>
									{setup.after > 0
										? "End here and take questions"
										: "End the talk here"}
								</Button>
							)}
							{recording && (
								<Button
									variant="quiet"
									disabled={mic.state === "writing"}
									onClick={mic.stop}
								>
									Pause
								</Button>
							)}
							{deck.voice && !recording && (
								<Button
									variant="plain"
									onClick={() => set({ typing: !typing })}
								>
									{typing ? "Use the microphone" : "Type instead"}
								</Button>
							)}
						</div>
					)
				)}
			</section>
			<aside aria-label="Time and notes" className="grid content-start gap-6">
				<TimeRuler
					label={typing ? "As you typed it, spoken" : "Time"}
					seconds={seconds}
					limit={setup.minutes * 60}
					tick={60}
				/>
				{talking && (
					<p>
						Slide <strong className="tabular">{kept.slide + 1}</strong> of{" "}
						{slides.length}
						<span className="block text-muted-foreground">
							{next ? `Next: ${next.title}` : "This is the last one"}
						</span>
					</p>
				)}
				{talking && slide.notes && (
					<details className="group border-t">
						<Opens>Your notes</Opens>
						<p className="whitespace-pre-line pb-4">{slide.notes}</p>
					</details>
				)}
			</aside>
		</div>
	);
}
