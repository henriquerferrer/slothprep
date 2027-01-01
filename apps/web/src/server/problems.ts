import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Coding problems solved somewhere else. Only the result is kept here.

export const ProblemSchema = z.object({
	/** Made by the form, so the same result sent twice counts once. */
	ref: z.string().min(8).max(100),
	title: z.string().trim().min(1).max(200),
	url: z
		.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)])
		.default(""),
	difficulty: z.enum(["easy", "medium", "hard"]),
	minutes: z.number().positive().max(600),
	solved: z.enum(["alone", "hint", "no"]),
});
export type ProblemInput = z.input<typeof ProblemSchema>;

const LIMIT_SECONDS = 25 * 60;

const getProblems = createServerFn({ method: "GET" }).handler(async () => {
	const { readProgress } = await import("./progress.server");
	const { schedule } = await import("@slothprep/core/schedule");
	const { progress, problem } = readProgress();
	if (!progress) return { problem, problems: null };
	return {
		problem,
		problems: schedule(progress)
			.filter((i) => i.kind === "problem")
			.map((i) => ({
				...i,
				id: i.key.slice("problem:".length),
				difficulty:
					progress.items[i.key]?.history.at(-1)?.difficulty ??
					("medium" as const),
			})),
	};
});

export const logProblem = createServerFn({ method: "POST" })
	.validator(ProblemSchema)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { problemKey, rateProblem, record, schedule, withdraw } =
			await import("@slothprep/core/schedule");
		const seconds = Math.round(data.minutes * 60);
		let key = "";
		const progress = workspace().updateProgress((all) => {
			// Sent again after the answer got lost, maybe corrected since.
			const p = withdraw(all, data.ref);
			key = problemKey(p, data.title);
			return record(
				p,
				{
					key,
					kind: "problem",
					title: data.title,
					...(data.url && { url: data.url }),
				},
				{
					ref: data.ref,
					at: new Date().toISOString(),
					rating: rateProblem({
						solved: data.solved,
						seconds,
						limit: LIMIT_SECONDS,
					}),
					seconds,
					limit: LIMIT_SECONDS,
					solved: data.solved,
					difficulty: data.difficulty,
				},
			);
		});
		return {
			title: data.title,
			due: schedule(progress).find((i) => i.key === key)?.due ?? null,
		};
	});

export const problemsQuery = queryOptions({
	queryKey: ["drills", "problems"],
	queryFn: () => getProblems(),
	staleTime: 0,
});
