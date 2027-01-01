import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(300) });

const getPlan = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { planState } = await import("./plans.server");
		const { storiesIfReadable } = await import("./open.server");
		const { localDay } = await import("@slothprep/core/dates");
		const state = planState(data.id);
		if (!state) return null;
		const titles = new Map(
			storiesIfReadable().stories.map((s) => [s.id, s.title]),
		);
		return {
			...state,
			plan: state.plan && {
				...state.plan,
				madeOn: localDay(state.plan.at),
				questions: state.plan.questions.map(({ story, ...q }) => ({
					...q,
					// A story can be renamed or deleted after the plan was made.
					story:
						story && titles.has(story)
							? { id: story, title: titles.get(story) ?? "" }
							: null,
				})),
			},
		};
	});

export const startPlan = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { startPlan } = await import("./plans.server");
		startPlan(data.id);
	});

export const planQuery = (id: string) =>
	queryOptions({
		queryKey: ["files", "plan", id],
		queryFn: () => getPlan({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
