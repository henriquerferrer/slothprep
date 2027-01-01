import type { CaseResult } from "@slothprep/core/drill-runner";
import {
	differingLiterals,
	pythonLiteral,
} from "@slothprep/core/python-literal";
import { Tag } from "#/components/ui";

const STATUS = {
	passed: "Passed",
	wrong: "Wrong result",
	timeout: "Too slow",
	crashed: "Crashed",
} as const;

export function Results({ results }: { results: CaseResult[] }) {
	const failed = results.filter((r) => r.status !== "passed");
	const passed = results.filter((r) => r.status === "passed");
	return (
		<section
			aria-label="Test results"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
			tabIndex={0}
			className="rounded-lg bg-sunken px-4 py-3 lg:max-h-[38dvh] lg:min-h-44 lg:overflow-y-auto"
		>
			<h2 className="tabular font-bold">
				{passed.length} of {results.length} tests pass
			</h2>
			<ul className="divide-y">
				{failed.map((r) => {
					const shown =
						r.detail && differingLiterals(r.detail.expected, r.detail.got);
					return (
						<li key={r.name} className="grid gap-2 py-3">
							<p className="flex flex-wrap items-center gap-3">
								<Tag tone="gap">{STATUS[r.status]}</Tag>
								<span className="font-semibold">{r.name}</span>
								{!r.sample && (
									<span className="text-muted-foreground text-sm">
										Hidden test
									</span>
								)}
							</p>
							{r.returned !== undefined && (
								<p className="text-sm">
									simulate returned {r.returned} result
									{r.returned === 1 ? "" : "s"}. It must return one per command.
								</p>
							)}
							{r.detail && shown && (
								<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm [&_dd]:min-w-0 [&_dd]:break-words [&_dd]:font-mono [&_dt]:text-muted-foreground">
									<dt>Command {r.detail.index + 1}</dt>
									<dd>{pythonLiteral(r.detail.command)}</dd>
									<dt>Expected</dt>
									<dd>{shown.expected}</dd>
									<dt>Got</dt>
									<dd>
										{r.returned !== undefined && r.detail.index >= r.returned
											? "No result"
											: shown.got}
									</dd>
								</dl>
							)}
							{r.error && <Output label="Error">{r.error}</Output>}
							{r.printed && <Output label="Printed">{r.printed}</Output>}
						</li>
					);
				})}
			</ul>
			{passed.length > 0 && failed.length > 0 && (
				<p className="pt-2 text-muted-foreground text-sm">
					Passing: {passed.map((r) => r.name).join("; ")}
				</p>
			)}
		</section>
	);
}

function Output({ label, children }: { label: string; children: string }) {
	return (
		<div className="text-sm">
			<p className="text-muted-foreground">{label}</p>
			<pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono">
				{children.trimEnd()}
			</pre>
		</div>
	);
}
