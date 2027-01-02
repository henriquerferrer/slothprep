import { type Exercise, exercisesFor } from "@slothprep/core/exercises";
import { Link } from "@tanstack/react-router";
import { buttonClass } from "./ui";

const LABEL: Record<Exclude<Exercise["kind"], "mock">, string> = {
	design: "Design a system",
	talk: "Give a presentation",
	assisted: "Code with an assistant",
	drill: "Do a coding drill",
};
const TALKING: Record<Extract<Exercise, { kind: "mock" }>["round"], string> = {
	screen: "Mock recruiter screen",
	"hiring-manager": "Mock hiring manager",
	technical: "Mock technical talk",
	"system-design": "Mock system design talk",
	behavioral: "Mock interview",
	onsite: "Mock onsite",
	final: "Mock final round",
};

/** The exercises that prepare for an interview described in `text`. */
export function PractiseFor({
	text,
	slug,
	name,
}: {
	text: string;
	slug: string;
	/** What it is called, for someone who hears only the links. */
	name: string;
}) {
	const className = buttonClass({ variant: "quiet" });
	return (
		<ul aria-label={`Practise for ${name}`} className="flex flex-wrap gap-2">
			{exercisesFor(text).map((e) => (
				<li key={e.kind} className="flex">
					{e.kind === "mock" ? (
						<Link
							to="/mock"
							search={{ company: slug, round: e.round }}
							className={className}
						>
							{TALKING[e.round]}
						</Link>
					) : e.kind === "design" ? (
						<Link to="/design" search={{ company: slug }} className={className}>
							{LABEL.design}
						</Link>
					) : e.kind === "talk" ? (
						<Link to="/present" className={className}>
							{LABEL.talk}
						</Link>
					) : (
						<Link
							to="/drills"
							search={e.kind === "assisted" ? { with: "assistant" } : {}}
							className={className}
						>
							{LABEL[e.kind]}
						</Link>
					)}
				</li>
			))}
		</ul>
	);
}
