import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "#/components/ui";
import { pageTitle } from "#/lib/page";

export const Route = createFileRoute("/practice")({
	head: () => pageTitle("Practice"),
	component: PracticePage,
});

const WAYS = [
	{
		to: "/mock",
		title: "Mock interview",
		text: "An interviewer asks, one question at a time, and follows up.",
	},
	{
		to: "/questions",
		title: "Questions you were asked",
		text: "What went worst comes first, to be asked again.",
	},
	{
		to: "/rehearse",
		title: "Rehearse a story",
		text: "Tell it from memory, in one minute, or against a sceptic.",
	},
	{
		to: "/present",
		title: "Give a presentation",
		text: "Talk to your slides while a panel listens and interrupts.",
	},
	{
		to: "/design",
		title: "System design",
		text: "Five steps in 45 minutes, each reviewed before the next one opens.",
	},
	{
		to: "/drills",
		title: "Drills",
		text: "Build something in stages, against the clock, with hidden tests.",
	},
] as const;

/** Where a phone finds every way to practise. */
function PracticePage() {
	return (
		<>
			<PageHeader title="Practice" />
			<ul className="divide-y border-y">
				{WAYS.map((w) => (
					<li key={w.to}>
						<Link to={w.to} className="block py-4 hover:bg-lichen/50">
							<span className="block font-bold text-lg">{w.title}</span>
							<span className="text-muted-foreground">{w.text}</span>
						</Link>
					</li>
				))}
			</ul>
		</>
	);
}
