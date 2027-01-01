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

export const reviewQuery = (id: string) =>
	queryOptions({
		queryKey: ["drills", "review", id],
		queryFn: () => getReview({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
