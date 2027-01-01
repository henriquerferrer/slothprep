import { speakingSeconds } from "@slothprep/core/measure";
import {
	MODES,
	type Mode,
	questionAmong,
	questionFor,
} from "@slothprep/core/rehearsal-modes";
import { type Said, secondsWith } from "@slothprep/core/spoken";
import type { Story } from "@slothprep/core/stories";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { Listening } from "#/components/listening";
import { TimeRuler } from "#/components/time-ruler";
import {
	Button,
	buttonClass,
	ErrorNote,
	Field,
	inputClass,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { useMicrophone } from "#/lib/audio/use-microphone";
import { problemText } from "#/lib/page";
import { useStored } from "#/lib/stored";
import { askChallenge, type Told, tellStory } from "#/server/rehearse";
import { voiceQuery } from "#/server/voice";
import { Result } from "./result";

interface Kept {
	/** Names this telling, so sending it twice counts once. */
	ref: string;
	text: string;
	/** What the microphone wrote, before any correction. */
	said: Said;
	story: string;
	challenge: string;
	told: Told | null;
}

const EARLIER = "rehearse-challenges-";
const earlier = (story: string): string[] => {
	try {
		return JSON.parse(sessionStorage.getItem(EARLIER + story) ?? "[]");
	} catch {
		return [];
	}
};
const remember = (story: string, challenge: string) => {
	try {
		sessionStorage.setItem(
			EARLIER + story,
			JSON.stringify([...earlier(story), challenge].slice(-20)),
		);
	} catch {
		// A challenge may then come up twice.
	}
};

/** One telling: what was asked, the telling, and how it compares. */
export function RehearsalRoom({
	stories,
	story,
	mode,
	n,
	onAgain,
}: {
	stories: Story[];
	/** Null for a cold question, where choosing it is part of the exercise. */
	story: Story | null;
	mode: Mode;
	n: number;
	onAgain: () => void;
}) {
	const client = useQueryClient();
	const heading = useRef<HTMLHeadingElement>(null);
	const [kept, keep] = useStored<Kept>(
		`rehearse-${mode}-${story?.id ?? ""}-${n}`,
		() => ({
			ref: crypto.randomUUID(),
			text: "",
			said: { text: "", seconds: null },
			story: story?.id ?? "",
			challenge: "",
			told: null,
		}),
	);
	const ask = useMutation({
		mutationFn: (id: string) =>
			askChallenge({ data: { story: id, earlier: earlier(id) } }),
		onSuccess: (challenge, id) => {
			remember(id, challenge);
			keep({ challenge });
		},
	});
	const check = useMutation({
		mutationFn: (k: Kept) =>
			tellStory({
				data: {
					ref: k.ref,
					story: k.story,
					mode,
					question,
					text: k.text.trim(),
					seconds: secondsWith(k.said, k.text),
				},
			}),
		onSuccess: async (told) => {
			keep({ told });
			announce("Your telling is checked");
			heading.current?.focus();
			await client.invalidateQueries({ queryKey: ["files"] });
		},
	});

	const waiting = mode === "hostile" && kept !== null && !kept.challenge;
	const asked = useRef(false);
	const { mutate } = ask;
	useEffect(() => {
		if (!waiting || !story || asked.current) return;
		asked.current = true;
		mutate(story.id);
	}, [waiting, story, mutate]);

	const question =
		mode === "hostile"
			? (kept?.challenge ?? "")
			: story
				? questionFor(mode, story, n)
				: questionAmong(stories, n);
	const { data: voice } = useQuery(voiceQuery);
	const box = useRef<HTMLTextAreaElement>(null);
	const mic = useMicrophone({
		// People pause in the middle of a story, and it has one end.
		hold: () => true,
		onSaid: (said) => keep({ text: said.text, said }),
		onOver: () => box.current?.focus(),
	});
	const recording = mic.state !== "off";
	const seconds = mic.seconds ?? (kept && secondsWith(kept.said, kept.text));
	const ready =
		!recording && Boolean(kept?.text.trim() && kept.story && question);
	const send = () => {
		if (kept && ready && !check.isPending) check.mutate(kept);
	};

	return (
		<div className="pt-8 md:pt-12">
			<p className="text-muted-foreground">
				{MODES[mode].label}
				{story && mode !== "recall" && mode !== "compress" && (
					<>, with “{story.title}”</>
				)}
			</p>
			<h1
				ref={heading}
				tabIndex={-1}
				aria-live="polite"
				aria-busy={waiting}
				className="max-w-prose pt-2 pb-6 font-bold text-2xl leading-snug outline-none md:text-3xl md:leading-snug"
			>
				{question || (
					<span className="font-normal text-muted-foreground">
						{ask.error ? "No question came" : "The sceptic is thinking"}
					</span>
				)}
			</h1>
			{ask.error && story && (
				<div className="grid max-w-prose justify-items-start gap-3 pb-6">
					<ErrorNote>{problemText(ask.error)}</ErrorNote>
					<Button onClick={() => ask.mutate(story.id)}>Try again</Button>
				</div>
			)}
			{kept?.told ? (
				<Result told={kept.told} story={kept.story} text={kept.text} />
			) : (
				<form
					className="grid max-w-2xl gap-5 pb-10"
					onSubmit={(e) => {
						e.preventDefault();
						send();
					}}
				>
					<Field
						label="Tell it"
						hint={
							voice?.installed
								? "Use the microphone, or type it as you would say it."
								: "Say it out loud first, then type it as you said it."
						}
					>
						<textarea
							ref={box}
							rows={10}
							maxLength={50_000}
							disabled={!kept}
							// Not disabled, which would throw focus off it.
							readOnly={check.isPending || recording}
							value={kept?.text ?? ""}
							onChange={(e) => {
								const text = e.target.value;
								keep({
									text,
									...(!text.trim() && { said: { text: "", seconds: null } }),
								});
							}}
							onKeyDown={(e) => {
								if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
								if (recording) mic.stop();
								else send();
							}}
							className={`${inputClass} text-lg leading-relaxed disabled:opacity-55`}
						/>
					</Field>
					{mic.state !== "off" && (
						<Listening state={mic.state} level={mic.level} />
					)}
					{mic.problem && <ErrorNote>{mic.problem}</ErrorNote>}
					{voice?.installed && (
						<div>
							{recording ? (
								<Button disabled={mic.state === "writing"} onClick={mic.stop}>
									Stop
								</Button>
							) : (
								<Button
									variant="quiet"
									disabled={!kept || check.isPending || !question}
									onClick={() =>
										mic.start({
											text: kept?.text ?? "",
											seconds,
										})
									}
								>
									Use the microphone
								</Button>
							)}
						</div>
					)}
					{!story && (
						<Field label="Which story is this?">
							<select
								value={kept?.story ?? ""}
								disabled={!kept || check.isPending}
								onChange={(e) => keep({ story: e.target.value })}
								className={inputClass}
							>
								<option value="">Choose the story you told</option>
								{stories.map((s) => (
									<option key={s.id} value={s.id}>
										{s.title}
									</option>
								))}
							</select>
						</Field>
					)}
					<TimeRuler
						label={
							seconds !== null ? "How long it took" : "As you typed it, spoken"
						}
						seconds={seconds ?? speakingSeconds(kept?.text ?? "")}
						limit={MODES[mode].seconds}
					/>
					{check.error && <ErrorNote>{problemText(check.error)}</ErrorNote>}
					<div className="flex flex-wrap items-center gap-3">
						<Button type="submit" disabled={!ready || check.isPending}>
							{check.isPending ? "Comparing with your story" : "Check it"}
						</Button>
					</div>
				</form>
			)}
			{kept?.told && (
				<div className="flex flex-wrap gap-3 pb-10">
					<Button onClick={onAgain}>Tell it again</Button>
					<Link
						to="/rehearse"
						search={{ story: kept.story }}
						className={buttonClass({ variant: "quiet" })}
					>
						Another way or story
					</Link>
				</div>
			)}
		</div>
	);
}
