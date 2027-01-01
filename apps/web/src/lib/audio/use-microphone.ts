import { speakingSeconds } from "@slothprep/core/measure";
import { HEARING_RATE, joinSaid, type Said } from "@slothprep/core/spoken";
import type { Heard } from "@slothprep/core/voice";
import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "#/lib/announce";
import { problemText } from "#/lib/page";
import { hearMore, startListening, stopListening } from "#/server/voice";
import { type Microphone, openMicrophone, toBase64 } from "./microphone";

/** Someone who walked away should not leave the microphone on. */
const QUIET_MINUTES = 3;

const SAYS = {
	starting: "Getting the microphone ready",
	listening: "Listening",
	writing: "Writing down the rest",
} as const;
export type Hearing = keyof typeof SAYS;
export const hearingText = (state: Hearing) => SAYS[state];

/**
 * Writes down what is said. `onSaid` gets the whole text whenever there is
 * more of it, and `onOver` comes once, when a silence or `stop` has ended it.
 * When something goes wrong there is a `problem` and no `onOver`.
 */
export function useMicrophone(on: {
	/** Silence does not end it. Asked for every time, so it can change. */
	hold: () => boolean;
	/** Keeps the microphone open between two answers. */
	stay?: () => boolean;
	onSaid: (said: Said) => void;
	/** Every reply, also when nothing new was said. Words have their times. */
	onHeard?: (heard: Heard) => void;
	onOver: (said: Said) => void;
}) {
	const [state, setState] = useState<"off" | Hearing>("off");
	const [problem, setProblem] = useState<string | null>(null);
	const [seconds, setSeconds] = useState<number | null>(null);
	const latest = useRef(on);
	latest.current = on;
	const mic = useRef<Microphone | null>(null);
	/** The stretch of listening that counts. Older ones stop by themselves. */
	const run = useRef("");
	/** What `stop` ends with while nothing is recorded yet. */
	const early = useRef<Said | null>(null);

	const close = useCallback(() => {
		mic.current?.close();
		mic.current = null;
	}, []);
	const cancel = useCallback(() => {
		run.current = "";
		early.current = null;
		mic.current?.pause();
		if (!latest.current.stay?.() || mic.current?.lost()) close();
		setState("off");
		setSeconds(null);
	}, [close]);
	useEffect(
		() => () => {
			run.current = "";
			close();
		},
		[close],
	);
	useEffect(() => {
		if (state !== "off") announce(SAYS[state]);
	}, [state]);

	// Between two answers it may stay open, but not when nobody comes back.
	useEffect(() => {
		if (state !== "off") return;
		const timer = setTimeout(close, QUIET_MINUTES * 60_000);
		return () => clearTimeout(timer);
	}, [state, close]);

	const start = useCallback(
		async (before: Said = { text: "", seconds: null }) => {
			const key = crypto.randomUUID();
			run.current = key;
			early.current = before;
			const current = () => run.current === key;
			const earlier = before.seconds ?? speakingSeconds(before.text);
			setProblem(null);
			setState("starting");
			try {
				if (mic.current?.lost()) close();
				if (!mic.current) {
					const opened = await openMicrophone();
					// It was stopped or the page was left while the browser asked.
					if (!current()) return opened.close();
					mic.current = opened;
				}
				await startListening({ data: { key } });
				if (!current()) return;
				early.current = null;
				mic.current.record();
				setState("listening");
				setSeconds(earlier);
				let heard: Heard | null = null;
				let quiet = 0;
				let left = false;
				while (!heard?.over) {
					const samples = await mic.current?.take();
					if (!current()) return;
					if (!samples) break;
					heard = await hearMore({
						data: {
							key,
							pcm: toBase64(samples),
							hold: latest.current.hold(),
						},
					});
					if (!current()) return;
					setSeconds(earlier + heard.seconds);
					latest.current.onHeard?.(heard);
					if (heard.words.length > 0) {
						latest.current.onSaid(joinSaid(before, heard));
					}
					quiet = heard.speaking ? 0 : quiet + samples.length / HEARING_RATE;
					if (quiet > QUIET_MINUTES * 60) {
						left = true;
						break;
					}
				}
				if (!heard?.over) {
					mic.current?.pause();
					setState("writing");
					heard = await stopListening({ data: { key } });
					if (!current()) return;
				}
				latest.current.onHeard?.(heard);
				const lost = mic.current?.lost() ?? false;
				cancel();
				if (left) close();
				const said = joinSaid(before, heard);
				if (heard.words.length > 0) latest.current.onSaid(said);
				if (lost) {
					setProblem(
						"The microphone was disconnected. Connect it and go on, or type your answer.",
					);
				} else if (left) {
					setProblem(
						`Nothing was heard for ${QUIET_MINUTES} minutes, so the microphone was switched off.`,
					);
				} else latest.current.onOver(said);
			} catch (e) {
				if (!current()) return;
				cancel();
				close();
				setProblem(problemText(e));
			}
		},
		[cancel, close],
	);

	return {
		state,
		problem,
		/**
		 * How long the answer is so far. Words come at the next pause, and time
		 * does not wait for them. Null while it does not listen.
		 */
		seconds,
		start,
		/** Ends the answer. `onOver` follows once the rest is written down. */
		stop: useCallback(() => {
			const before = early.current;
			if (!before) return mic.current?.pause();
			cancel();
			latest.current.onOver(before);
		}, [cancel]),
		/** Ends it without an answer. */
		cancel,
		/** Switches the microphone off when it was kept open. */
		close,
		/** Seconds since this recording began, 0 until it does. */
		at: useCallback(
			() => (early.current ? 0 : (mic.current?.seconds() ?? 0)),
			[],
		),
		level: useCallback(() => mic.current?.level() ?? 0, []),
	};
}
