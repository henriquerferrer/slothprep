import {
	type Design,
	type Designs,
	designSession,
	openDesigns,
	reviewStep,
} from "@slothprep/core/design";
import { DESIGN_MINUTES, PROBLEMS, STEPS } from "@slothprep/core/design-steps";
import { slugify } from "@slothprep/core/text";
import { env } from "#/env";
import { stateDir } from "./drills.server";
import { workspace } from "./open.server";
import { saveSession, startScoring } from "./scores.server";

let opened: Designs | undefined;
const designs = () => {
	opened ??= openDesigns(stateDir(), {
		review: (design, step) =>
			reviewStep(design, step, { model: env.SLOTHPREP_INTERVIEWER_MODEL }),
	});
	return opened;
};

const reviewed = (d: Design) => d.steps.some((s) => s.review !== null);
const idOf = (title: string) => slugify(title) || "own";

/** What there is to design, with the user's own problems after ours. */
function problems() {
	const earlier = designs().list();
	const own = new Map(
		earlier
			.map(({ problem }) => ({ ...problem, id: idOf(problem.title) }))
			.filter((p) => !PROBLEMS.some((q) => q.id === p.id))
			.reverse()
			.map((p) => [p.id, p] as const),
	);
	return [...PROBLEMS, ...own.values()].map((p) => ({
		...p,
		last:
			earlier.find((d) => d.sessionId && idOf(d.problem.title) === p.id)
				?.finishedAt ?? null,
	}));
}

export const designSetup = () => ({
	minutes: DESIGN_MINUTES,
	problems: problems(),
	companies: workspace()
		.companies()
		.map(({ slug, company, role }) => ({ slug, company, role })),
	unfinished: designs()
		.list()
		.filter(
			(d) => !d.sessionId && (reviewed(d) || (d.touched && !d.finishedAt)),
		)
		.map((d) => ({
			id: d.id,
			title: d.problem.title,
			startedAt: d.startedAt,
			step: STEPS[d.current]?.title ?? null,
		})),
});

export function startDesign(given: {
	problem: string | null;
	own: { title: string; text: string };
	slug: string | null;
	ask: string;
}): string {
	const problem =
		given.problem === null
			? given.own
			: problems().find((p) => p.id === given.problem);
	if (!problem) throw new Error("There is no such problem.");
	const entry = workspace()
		.companies()
		.find((c) => c.slug === given.slug);
	return designs().start({
		problem: { title: problem.title, text: problem.text },
		company: entry?.company ?? "",
		role: entry?.role ?? "",
		ask: given.ask,
	}).id;
}

/** With whether the open step is being reviewed right now. */
const forPage = (d: Design) => ({ ...d, reviewing: designs().reviewing(d.id) });

export const oneDesign = (id: string) => {
	const d = designs().get(id);
	return d && forPage(d);
};
export const submitStep = async (
	id: string,
	step: number,
	text: string,
	diagram: string,
) => forPage(await designs().submit(id, step, text, diagram));
export const beatDesign = (id: string, touched: boolean) =>
	forPage(designs().beat(id, touched));
export const changeStep = (id: string, step: number, reply: string) =>
	forPage(designs().change(id, step, reply));

/** Saves it once and starts its score. Null when nothing was reviewed. */
export function endDesign(id: string, reply: string): string | null {
	const d = designs().finish(id, reply);
	if (d.sessionId || !reviewed(d)) return d.sessionId;
	const sessionId = saveSession(designSession(d));
	designs().saved(id, sessionId);
	startScoring(sessionId);
	return sessionId;
}

export function goOn(id: string, step: number, reply: string) {
	const d = designs().goOn(id, step, reply);
	if (d.finishedAt) endDesign(id, "");
	return forPage(designs().get(id) ?? d);
}
