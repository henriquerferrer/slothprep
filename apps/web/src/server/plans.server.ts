import {
	type CompanyPlan,
	makePlan,
	parsePlan,
	planPath,
	planSources,
	serializePlan,
} from "@slothprep/core/plan";
import { env } from "#/env";
import { workspace } from "./open.server";

// Like scoring, this goes on without the page that asked for it.
const running = new Set<string>();
const failed = new Map<string, string>();

const message = (e: unknown) =>
	e instanceof Error ? e.message : "The plan could not be made.";

const known = (slug: string) =>
	workspace()
		.companies()
		.some((c) => c.slug === slug);

export function startPlan(slug: string): void {
	if (running.has(slug) || !known(slug)) return;
	failed.delete(slug);
	const sources = planSources(workspace(), slug);
	running.add(slug);
	makePlan(sources, { slug, model: env.SLOTHPREP_GRADER_MODEL })
		.then((plan) => workspace().write(planPath(slug), serializePlan(plan)))
		.catch((e) => {
			failed.set(slug, message(e));
		})
		.finally(() => running.delete(slug));
}

function readPlan(slug: string): {
	plan: CompanyPlan | null;
	problem: string | null;
} {
	try {
		const text = workspace().read(planPath(slug));
		return { plan: text === null ? null : parsePlan(text), problem: null };
	} catch (e) {
		return { plan: null, problem: message(e) };
	}
}

export function planState(slug: string) {
	if (!known(slug)) return null;
	const { plan, problem } = readPlan(slug);
	return {
		running: running.has(slug),
		problem: failed.get(slug) ?? problem,
		plan,
	};
}
