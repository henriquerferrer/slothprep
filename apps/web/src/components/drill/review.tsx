import type { Attempt, Files } from "@slothprep/core/attempts";
import { clock, localDay, longDate } from "@slothprep/core/dates";
import type { PublicDrill, SourceFile } from "@slothprep/core/drills";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CodeEditor } from "#/components/code-editor";
import { Tabs } from "#/components/tabs";
import { TimeRuler } from "#/components/time-ruler";
import { buttonClass, ErrorNote, PageHeader, Section } from "#/components/ui";
import { runQuery } from "#/server/drills";
import { AiUse } from "./ai-use";
import { CodeReview } from "./code-review";

/** A finished attempt: time per level, the code at every run, one solution. */
export function DrillReview({
	attempt,
	drill,
	files,
	reference,
	due,
	progressProblem,
}: {
	attempt: Attempt;
	drill: PublicDrill;
	files: Files;
	reference: SourceFile[] | null;
	due: string | null;
	progressProblem: string | null;
}) {
	const [tab, setTab] = useState("final");
	const run = tab.startsWith("run-") ? Number(tab.slice(4)) : null;
	const { data: snapshot } = useQuery({
		...runQuery(attempt.id, run ?? 1),
		enabled: run !== null,
	});
	const shown =
		tab === "reference"
			? Object.fromEntries((reference ?? []).map((f) => [f.path, f.text]))
			: run === null
				? files
				: snapshot;
	const complete = attempt.passed.length === drill.levels.length;
	return (
		<>
			<PageHeader
				title={drill.title}
				lead={`${complete ? "All levels passed" : `Stopped at level ${attempt.level} of ${drill.levels.length}`}, ${longDate(localDay(attempt.startedAt))}`}
				actions={
					<Link
						to="/drills/$id"
						params={{ id: drill.id }}
						className={buttonClass({ variant: "quiet" })}
					>
						Practise it again
					</Link>
				}
			/>
			{due && (
				<p className="pb-8 text-lg">
					Comes back on <strong>{longDate(due)}</strong>.
				</p>
			)}
			{progressProblem && (
				<div className="pb-8">
					<ErrorNote>
						That date is not saved yet and will be tried again.{" "}
						{progressProblem}
					</ErrorNote>
				</div>
			)}
			<Section title="Time per level">
				{attempt.passed.length === 0 ? (
					<p className="text-muted-foreground">No level passed this time.</p>
				) : (
					<div className="grid max-w-2xl gap-5">
						{attempt.passed.map((p) => {
							const level = drill.levels[p.level - 1];
							return (
								level && (
									<TimeRuler
										key={p.level}
										label={`${p.level}. ${level.title}`}
										seconds={p.seconds}
										limit={level.minutes * 60}
										tick={60}
									/>
								)
							);
						})}
					</div>
				)}
			</Section>
			{attempt.assisted && <AiUse id={attempt.id} files={files} />}
			<CodeReview id={attempt.id} />
			<Section
				title="Code"
				aside={`${attempt.runs.length} test run${attempt.runs.length === 1 ? "" : "s"}`}
			>
				<Tabs
					label="Versions"
					value={tab}
					onChange={setTab}
					tabs={[
						{ id: "final", label: "Where you ended" },
						{ id: "reference", label: "One good solution" },
						...attempt.runs.map((r) => ({
							id: `run-${r.n}`,
							label: `Run ${r.n}: ${r.passed}/${r.total}, ${clock((Date.parse(r.at) - Date.parse(attempt.startedAt)) / 1000)}`,
						})),
					]}
				>
					{Object.entries(shown ?? {}).map(([path, text]) => (
						<div key={path} className="border-b last:border-b-0">
							<p className="px-4 pt-3 font-semibold text-sm">{path}</p>
							<CodeEditor
								key={`${tab}-${path}`}
								name={path}
								value={text}
								readOnly
							/>
						</div>
					))}
				</Tabs>
			</Section>
		</>
	);
}
