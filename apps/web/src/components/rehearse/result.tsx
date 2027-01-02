import { longDate } from "@slothprep/core/dates";
import type { RatingName } from "@slothprep/core/schedule";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TimeRuler } from "#/components/time-ruler";
import { ErrorNote, Opens, Section } from "#/components/ui";
import type { Told } from "#/server/rehearse";

const HEADLINE: Record<RatingName, string> = {
	easy: "You have this one",
	good: "Good, with something left out",
	hard: "Not there yet",
	again: "It did not answer the question",
};

const list = (items: string[]) =>
	new Intl.ListFormat("en", { type: "conjunction" }).format(items);

export function Result({
	told,
	story,
	text,
}: {
	told: Told;
	story: string;
	text: string;
}) {
	return (
		<Section title="How it went">
			<div className="grid max-w-prose gap-5">
				<div>
					<p className="font-bold text-3xl">{HEADLINE[told.rating]}</p>
					{told.next && <p className="pt-3 text-lg">{told.next}</p>}
					{told.withheld > 0 && (
						<p className="pt-3 text-muted-foreground">
							Something Claude wrote here was left out because it contains a
							claim you took back or must not make.
						</p>
					)}
				</div>
				{told.claims.length > 0 && (
					<ErrorNote>
						You made a claim you took back: {list(told.claims)}.
					</ErrorNote>
				)}
				{told.names.length > 0 && (
					<ErrorNote>
						You said a name to keep to yourself: {list(told.names)}.
					</ErrorNote>
				)}
				<TimeRuler
					label={told.spoken ? "How long it took" : "As you typed it, spoken"}
					seconds={told.seconds}
					limit={told.limit}
				/>
				<dl className="divide-y border-y">
					{told.closer && (
						<Row title="Another story">
							“{told.closer.title}” may be closer to this question.
						</Row>
					)}
					<Row title="Left out">
						{told.missing.length > 0 ? (
							<Lines lines={told.missing} />
						) : (
							"Nothing that matters."
						)}
					</Row>
					{told.numbers.length > 0 && (
						<Row title="Numbers you did not say">{list(told.numbers)}</Row>
					)}
					{told.changed.length > 0 && (
						<Row title="Told differently">
							<ul className="grid gap-2">
								{told.changed.map((c) => (
									<li key={c.said}>
										You said “{c.said}”. Your story says: {c.story}
									</li>
								))}
							</ul>
						</Row>
					)}
					{told.kept.length > 0 && (
						<Row title="Came across">
							<Lines lines={told.kept} />
						</Row>
					)}
					{told.anchors.length > 0 && (
						<Row title="Your anchors">
							<Lines lines={told.anchors} />
						</Row>
					)}
				</dl>
				<details className="group">
					<Opens>What you said</Opens>
					<p className="whitespace-pre-line pb-3">{text}</p>
				</details>
				{told.due && <p>Comes back on {longDate(told.due)}.</p>}
				{told.progressProblem && <ErrorNote>{told.progressProblem}</ErrorNote>}
				<div className="text-muted-foreground">
					<p>Compared with your story by Claude. It can be wrong.</p>
					<Link
						to="/stories/$id"
						params={{ id: story }}
						className="inline-flex min-h-11 items-center text-foreground underline decoration-control underline-offset-4 hover:decoration-2"
					>
						Open the story
					</Link>
				</div>
			</div>
		</Section>
	);
}

function Row({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[10rem_1fr]">
			<dt className="font-semibold">{title}</dt>
			<dd className="min-w-0">{children}</dd>
		</div>
	);
}

function Lines({ lines }: { lines: string[] }) {
	return (
		<ul className="grid list-disc gap-1 pl-5">
			{lines.map((l) => (
				<li key={l}>{l}</li>
			))}
		</ul>
	);
}
