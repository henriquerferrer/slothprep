import { longDate } from "@slothprep/core/dates";
import { Link } from "@tanstack/react-router";
import { Section } from "#/components/ui";
import { Level } from "./level";

/** "1 Jan" */
const shortDay = (date: string) => {
	const [day, month = ""] = longDate(date).split(" ");
	return `${day} ${month.slice(0, 3)}`;
};

interface Scored {
	id: string;
	date: string;
	dimensions: { id: string; label: string; level: number }[];
}

/** Each dimension across the last scored sessions, oldest on the left. */
export function Levels({ title, scored }: { title: string; scored: Scored[] }) {
	const newest = scored.at(-1);
	if (!newest) return null;
	const labels = new Map(
		scored.flatMap((s) => s.dimensions.map((d) => [d.id, d.label])),
	);
	return (
		<Section title={title}>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard
				tabIndex={0}
				aria-label={`${title}, session by session`}
				className="relative overflow-x-auto border-y"
			>
				<table className="text-left">
					<thead>
						<tr>
							<th scope="col" className="py-2 pr-6">
								<span className="sr-only">Dimension</span>
							</th>
							{scored.map((s) => (
								<th key={s.id} scope="col" className="px-1 font-normal">
									<Link
										to="/history/$id"
										params={{ id: s.id }}
										className="tabular inline-flex whitespace-nowrap min-h-11 min-w-11 items-center justify-center text-canopy text-sm underline underline-offset-4"
									>
										<span className="sr-only">Session on </span>
										{shortDay(s.date)}
									</Link>
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y border-t">
						{[...labels].map(([id, label]) => (
							<tr key={id}>
								<th scope="row" className="py-2.5 pr-6 font-semibold">
									{label}
								</th>
								{scored.map((s) => {
									const d = s.dimensions.find((x) => x.id === id);
									return (
										<td key={s.id} className="px-1 text-center">
											{d ? (
												<Level level={d.level} wordless />
											) : (
												<span className="sr-only">Not judged</span>
											)}
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</section>
			<p className="pt-3 text-muted-foreground">
				From one step, missing, to four, strong. Newest on the right.
			</p>
		</Section>
	);
}
