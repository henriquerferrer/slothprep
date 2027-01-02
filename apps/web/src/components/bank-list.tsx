import type { BankQuestion, BankStatus } from "@slothprep/core/question-bank";
import { Link } from "@tanstack/react-router";
import { buttonClass, Tag, type Tone } from "./ui";

const STATUS: Record<BankStatus, readonly [string, Tone]> = {
	gap: ["A gap", "gap"],
	partly: ["Partly", "due"],
	good: ["Went well", "good"],
};
const ORDER = { gap: 0, partly: 1, none: 2, good: 3 };
const rank = (q: BankQuestion) => ORDER[q.status ?? "none"];

/** Questions from the bank, what went worst first. */
export function BankList({
	questions,
}: {
	questions: (BankQuestion & { slug: string | null })[];
}) {
	return (
		<ul className="divide-y border-y">
			{[...questions]
				.sort((a, b) => rank(a) - rank(b))
				.map((q) => {
					const [label, tone] = q.status
						? STATUS[q.status]
						: ["Not tried", "plain" as const];
					return (
						<li
							key={q.line}
							className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"
						>
							<div className="min-w-0 max-w-prose">
								<p>
									<strong>{q.question}</strong> <Tag tone={tone}>{label}</Tag>
								</p>
								{q.note && <p className="text-muted-foreground">{q.note}</p>}
							</div>
							<Link
								to="/mock"
								search={{
									ask: q.question.slice(0, 1000),
									...(q.slug && { company: q.slug }),
								}}
								className={buttonClass({ variant: "quiet" })}
							>
								Practise<span className="sr-only">: {q.question}</span>
							</Link>
						</li>
					);
				})}
		</ul>
	);
}
