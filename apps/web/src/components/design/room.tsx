import { clock } from "@slothprep/core/dates";
import { DESIGN_MINUTES, STEPS } from "@slothprep/core/design-steps";
import { parseDiagram } from "@slothprep/core/diagram";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { TimeRuler } from "#/components/time-ruler";
import {
	Button,
	buttonClass,
	ErrorNote,
	Field,
	inputClass,
	Opens,
	PageHeader,
	Tag,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { useArmed } from "#/lib/armed";
import { midSentence, problemText } from "#/lib/page";
import { forgetStored, useStored } from "#/lib/stored";
import {
	beatDesign,
	changeStep,
	designQuery,
	endDesign,
	goOn,
	type PageDesign,
	submitStep,
} from "#/server/design";
import { AskThisTime } from "./ask";
import { DiagramParts, Drawing } from "./diagram";

interface Draft {
	text: string;
	diagram: string;
	reply: string;
	/** The question the reply is for. */
	asked: string;
	/** The question after which this step was opened again in this browser. */
	reopened: string;
}
const EMPTY: Draft = {
	text: "",
	diagram: "",
	reply: "",
	asked: "",
	reopened: "",
};
const draftKey = (id: string, step: number) => `design-${id}-${step}`;

/** What has the focus. It is lost while that is disabled. */
const focused = () =>
	document.activeElement instanceof HTMLElement ? document.activeElement : null;

/** Seconds since this state of the design came from the server. */
function useSince(design: PageDesign, paused: boolean): number {
	const [now, setNow] = useState(0);
	const from = useRef({ design, at: 0 });
	useEffect(() => {
		from.current = { design, at: performance.now() };
		setNow(0);
	}, [design]);
	useEffect(() => {
		if (paused) return;
		const timer = setInterval(
			() => setNow((performance.now() - from.current.at) / 1000),
			1000,
		);
		return () => clearInterval(timer);
	}, [paused]);
	return from.current.design === design ? now : 0;
}

export function DesignRoom({ design }: { design: PageDesign }) {
	const { id, problem, current, reviewing } = design;
	const client = useQueryClient();
	const navigate = useNavigate();
	const step = STEPS[current];
	const at = design.steps[current];
	// Each step by itself, so that another tab at another step is left alone.
	const [kept, keep] = useStored<Draft>(
		draftKey(id, current),
		() => ({
			...EMPTY,
			text: (design.submitted ?? at)?.text ?? "",
			diagram: (design.submitted ?? at)?.diagram ?? "",
		}),
		"browser",
	);
	const draft = kept ?? EMPTY;
	const review = design.changing ? null : (at?.review ?? null);
	const reply = review && draft.asked === review.question ? draft.reply : "";

	const [busy, setBusy] = useState<"review" | "next" | "end" | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const [ending, setEnding] = useState(false);
	const armed = useArmed(ending);
	const waiting = busy !== null || reviewing;
	const here = useRef(true);
	useEffect(() => {
		here.current = true;
		return () => {
			here.current = false;
		};
	}, []);

	// Where the focus goes when the button that had it is gone. It waits until
	// that place is there and can be used.
	const places = {
		title: useRef<HTMLHeadingElement>(null),
		box: useRef<HTMLTextAreaElement>(null),
		verdict: useRef<HTMLHeadingElement>(null),
		ending: useRef<HTMLDivElement>(null),
		end: useRef<HTMLButtonElement>(null),
	};
	const goTo = useRef<keyof typeof places | HTMLElement | null>(null);
	useEffect(() => {
		const to =
			typeof goTo.current === "string"
				? places[goTo.current].current
				: goTo.current;
		if (!to || to.matches(":disabled")) return;
		to.focus();
		goTo.current = null;
	});

	// Goes up when something is sent and when its answer is there, so it is odd
	// in between.
	const sent = useRef(0);
	const touched = Boolean(draft.text.trim() || draft.diagram.trim());
	const over = design.finishedAt !== null;
	useEffect(() => {
		if (over) return;
		const beat = async () => {
			const before = sent.current;
			if (before % 2 === 1) return;
			try {
				const next = await beatDesign({ data: { id, touched } });
				// What was sent in the meantime knows better.
				if (here.current && sent.current === before) {
					client.setQueryData(designQuery(id).queryKey, next);
				}
			} catch {
				// The next button pressed says that the app is not running.
			}
		};
		void beat();
		const timer = setInterval(beat, reviewing ? 1500 : 20_000);
		return () => clearInterval(timer);
	}, [id, over, touched, reviewing, client]);
	const was = useRef(reviewing);
	useEffect(() => {
		if (was.current && !reviewing && review) announce("The review is ready");
		was.current = reviewing;
	}, [reviewing, review]);

	const since = useSince(design, busy === "review" || design.since === null);
	const running = design.ran + since;
	const thisStep = (at?.seconds ?? 0) + (review ? 0 : running);
	const all =
		design.steps.reduce((n, s) => n + s.seconds + s.replySeconds, 0) + running;

	async function act(
		what: NonNullable<typeof busy>,
		run: () => Promise<PageDesign>,
		focus: keyof typeof places,
	) {
		const from = focused();
		setBusy(what);
		setFailure(null);
		sent.current++;
		try {
			const next = await run();
			goTo.current = focus;
			client.setQueryData(designQuery(id).queryKey, next);
			if (next.current !== current) {
				forgetStored(draftKey(id, current), "browser");
			}
			if (!here.current) return;
			if (next.sessionId) return await leave(next.sessionId);
			if (focus === "verdict") announce("The review is ready");
		} catch (e) {
			if (here.current) setFailure(problemText(e));
			goTo.current = from;
		} finally {
			sent.current++;
			if (here.current) setBusy(null);
		}
	}
	const forget = () => {
		for (const i of STEPS.keys()) forgetStored(draftKey(id, i), "browser");
	};
	const leave = async (sessionId: string) => {
		forget();
		await client.invalidateQueries({ queryKey: ["files"] });
		await navigate({
			to: "/history/$id",
			params: { id: sessionId },
			replace: true,
		});
	};
	const reopen = async () => {
		const next = await changeStep({ data: { id, step: current, reply } });
		// The draft can be older than what was reviewed, when that was written in
		// another browser. Opened in another tab, it may be changed by now.
		if (at?.review && draft.reopened !== at.review.question) {
			const { text, diagram, review } = at;
			keep({ text, diagram, reopened: review.question });
		}
		return next;
	};
	const submit = () => {
		if (waiting || !draft.text.trim()) return;
		const { text, diagram } = draft;
		void act(
			"review",
			() => submitStep({ data: { id, step: current, text, diagram } }),
			"verdict",
		);
	};
	const end = async () => {
		const from = focused();
		setBusy("end");
		setFailure(null);
		sent.current++;
		try {
			const sessionId = await endDesign({ data: { id, reply } });
			if (!here.current) return;
			if (sessionId) return await leave(sessionId);
			forget();
			await client.invalidateQueries({ queryKey: ["files"] });
			await navigate({ to: "/design", replace: true });
		} catch (e) {
			if (!here.current) return;
			setFailure(problemText(e));
			setBusy(null);
			goTo.current = from;
		} finally {
			sent.current++;
		}
	};

	const anything = design.steps.some((s) => s.review);
	if (design.finishedAt || !step || !at) {
		return (
			<>
				<PageHeader
					title={problem.title}
					lead={
						design.sessionId
							? "This design is finished."
							: anything
								? "This design is finished but not saved yet."
								: "This design was ended before a step was reviewed."
					}
				/>
				<div className="grid justify-items-start gap-4">
					{failure && <ErrorNote>{failure}</ErrorNote>}
					{design.sessionId ? (
						<Link
							to="/history/$id"
							params={{ id: design.sessionId }}
							className={buttonClass()}
						>
							See how it went
						</Link>
					) : anything ? (
						<Button disabled={busy !== null} onClick={end}>
							Save and score it
						</Button>
					) : (
						<Link to="/design" className={buttonClass()}>
							Choose a problem
						</Link>
					)}
				</div>
			</>
		);
	}

	const next = STEPS[current + 1];
	const diagram = step.diagram ? parseDiagram(draft.diagram) : null;
	const before = design.steps.slice(0, current);
	return (
		<div
			data-wide
			className="grid gap-x-12 gap-y-8 pt-8 lg:grid-cols-[20rem_1fr] lg:grid-rows-[auto_1fr] lg:pb-16"
		>
			<section aria-label="Problem" className="grid content-start gap-5">
				<div>
					<p className="font-bold text-lg">{problem.title}</p>
					<p className="whitespace-pre-line pt-1">{problem.text}</p>
				</div>
				{design.ask && <AskThisTime question={design.ask} />}
				<TimeRuler
					label="This step"
					seconds={Math.round(thisStep)}
					limit={step.minutes * 60}
					tick={60}
				/>
			</section>

			<section aria-label="Step" className="min-w-0 lg:row-span-2">
				<h1
					ref={places.title}
					tabIndex={-1}
					className="font-bold text-3xl leading-tight outline-none"
				>
					{step.title}
				</h1>
				<p className="max-w-prose pt-2 text-lg">{step.ask}</p>
				<p className="max-w-prose pt-1 pb-5 text-muted-foreground">
					{step.covers}
				</p>

				{review ? (
					<>
						<div className="max-w-prose border-control border-l-2 pl-4">
							<p className="whitespace-pre-line">{at.text}</p>
						</div>
						{at.diagram && (
							<div className="pt-5">
								<Drawing text={at.diagram} />
							</div>
						)}
						<section
							aria-labelledby="review"
							className="mt-6 grid max-w-prose gap-4 border-t pt-5"
						>
							<h2
								id="review"
								ref={places.verdict}
								tabIndex={-1}
								className="font-bold text-xl outline-none"
							>
								Review
							</h2>
							{review.open.length > 0 ? (
								<div>
									<p>Still open:</p>
									<ul className="list-disc pl-5">
										{review.open.map((o) => (
											<li key={o}>{o}</li>
										))}
									</ul>
								</div>
							) : (
								<p>Nothing important is missing in this step.</p>
							)}
							<p className="font-bold text-lg">{review.question}</p>
							<Field label="Your answer">
								<textarea
									rows={4}
									maxLength={20_000}
									disabled={!kept}
									value={reply}
									onChange={(e) =>
										keep({ reply: e.target.value, asked: review.question })
									}
									className={`${inputClass} text-lg leading-relaxed`}
								/>
							</Field>
							<div className="flex flex-wrap gap-3">
								<Button
									disabled={busy !== null}
									onClick={() =>
										act(
											"next",
											() => goOn({ data: { id, step: current, reply } }),
											"title",
										)
									}
								>
									{next
										? `Go on to ${midSentence(next.title)}`
										: "Finish the design"}
								</Button>
								<Button
									variant="quiet"
									disabled={busy !== null}
									onClick={() => act("next", reopen, "box")}
								>
									Change this step
								</Button>
							</div>
						</section>
					</>
				) : (
					<div className="grid gap-5">
						{diagram && (
							<div className="grid gap-4">
								<div>
									<Field label="Diagram">
										<textarea
											rows={9}
											maxLength={20_000}
											spellCheck={false}
											disabled={!kept || waiting}
											value={draft.diagram}
											onChange={(e) => keep({ diagram: e.target.value })}
											placeholder={
												"flowchart LR\n  client[Client] -->|orders| api[API]\n  api --> db[(Database)]"
											}
											className={`${inputClass} font-mono text-sm leading-relaxed`}
										/>
									</Field>
									<p className="pt-1.5 text-muted-foreground">
										Mermaid: one connection per line. What stands in brackets is
										shown. <code>LR</code> draws to the right, <code>TD</code>{" "}
										downwards.
									</p>
								</div>
								<section
									aria-label="On your diagram"
									className="grid min-w-0 content-start gap-4"
								>
									{draft.diagram.trim() ? (
										<>
											<Drawing text={draft.diagram} />
											<DiagramParts diagram={diagram} />
										</>
									) : (
										<p className="text-muted-foreground">
											Your diagram appears here while you write it.
										</p>
									)}
								</section>
							</div>
						)}
						<Field label="What you would say">
							<textarea
								ref={places.box}
								rows={diagram ? 7 : 12}
								maxLength={50_000}
								disabled={!kept || waiting}
								value={draft.text}
								onChange={(e) => keep({ text: e.target.value })}
								onKeyDown={(e) => {
									if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
								}}
								className={`${inputClass} text-lg leading-relaxed`}
							/>
						</Field>
						{design.submitted && !waiting && !failure && (
							<p>This step was sent, but its review did not arrive.</p>
						)}
						<div>
							<Button
								disabled={!kept || waiting || !draft.text.trim()}
								onClick={submit}
							>
								{busy === "review" || reviewing
									? "Reading your step"
									: "Have it reviewed"}
							</Button>
						</div>
					</div>
				)}
				{failure && (
					<div className="pt-4">
						<ErrorNote>{failure}</ErrorNote>
					</div>
				)}
				{before.length > 0 && (
					<details className="group mt-8 border-t">
						<Opens>What you have so far</Opens>
						<div className="grid max-w-prose gap-6 pb-4">
							{before.map((s, i) => (
								<div key={STEPS[i]?.id}>
									<h2 className="font-bold">{STEPS[i]?.title}</h2>
									<p className="whitespace-pre-line">{s.text}</p>
									{s.diagram && <Drawing text={s.diagram} />}
									{s.reply && (
										<p className="whitespace-pre-line pt-2 text-muted-foreground">
											{s.review?.question} {s.reply}
										</p>
									)}
								</div>
							))}
						</div>
					</details>
				)}
			</section>

			<div className="grid content-start gap-5">
				<ol aria-label="Steps" className="divide-y border-y">
					{STEPS.map((s, i) => (
						<li
							key={s.id}
							aria-current={i === current ? "step" : undefined}
							className="flex min-h-11 items-center justify-between gap-4 py-1.5"
						>
							<span className={i === current ? "font-bold" : ""}>
								{s.title}
							</span>
							{i < current ? (
								<Tag tone="good">{clock(design.steps[i]?.seconds ?? 0)}</Tag>
							) : (
								<span className="text-muted-foreground">
									{i === current ? "Now" : "Not open yet"}
								</span>
							)}
						</li>
					))}
				</ol>
				<TimeRuler
					label="All steps"
					seconds={Math.round(all)}
					limit={DESIGN_MINUTES * 60}
					tick={300}
				/>
				{ending ? (
					<div
						ref={places.ending}
						tabIndex={-1}
						className="grid gap-3 border-clay border-l-4 bg-sunken px-4 py-3 outline-none"
					>
						<p>
							{anything
								? "The steps that were reviewed are saved and scored. You cannot go on with it."
								: "No step was reviewed yet, so nothing is kept."}
							{anything &&
								!review &&
								draft.text.trim() &&
								(design.changing
									? " Of this step, the version that was reviewed counts."
									: " What you wrote in this step is left out.")}
						</p>
						<div className="flex flex-wrap gap-2">
							<Button
								variant="quiet"
								onClick={() => {
									setEnding(false);
									goTo.current = "end";
								}}
							>
								Keep going
							</Button>
							<Button
								variant="danger"
								disabled={!armed || busy !== null}
								onClick={end}
							>
								End it now
							</Button>
						</div>
					</div>
				) : (
					<Button
						variant="plain"
						ref={places.end}
						className="-ml-4 justify-self-start"
						onClick={() => {
							setEnding(true);
							goTo.current = "ending";
						}}
					>
						End the design
					</Button>
				)}
			</div>
		</div>
	);
}
