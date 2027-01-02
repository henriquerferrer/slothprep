import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(200) });

const getReview = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { reviewState } = await import("./reviews.server");
		return reviewState(data.id);
	});

export const startReview = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { startReview } = await import("./reviews.server");
		startReview(data.id);
	});

const getUse = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { aiUseState } = await import("./reviews.server");
		return aiUseState(data.id);
	});

export const startUseReview = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { startUseReview } = await import("./reviews.server");
		startUseReview(data.id);
	});

export const reviewQuery = (id: string) =>
	queryOptions({
		queryKey: ["drills", "review", id],
		queryFn: () => getReview({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
/** How the assistant was used, measured and reviewed. */
export const aiUseQuery = (id: string) =>
	queryOptions({
		queryKey: ["drills", "use", id],
		queryFn: () => getUse({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
