import { RoundSchema } from "@slothprep/core/sessions";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(300) });

const getScore = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { scoreState } = await import("./scores.server");
		const { readProgress } = await import("./progress.server");
		const { schedule } = await import("@slothprep/core/schedule");
		const state = scoreState(data.id);
		if (!state) return null;
		const { progress, problem } = readProgress();
		const { localDate, localDay } = await import("@slothprep/core/dates");
		const key = `question:${state.score?.weakest}`;
		const due =
			(progress && schedule(progress).find((i) => i.key === key)?.due) || null;
		return {
			...state,
			/** When the weakest dimension comes back. */
			due,
			scoredOn: state.score && localDay(state.score.at),
			dueNow: due !== null && due <= localDate(new Date()),
			progressProblem: problem,
		};
	});

export const scoreSession = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { startScoring } = await import("./scores.server");
		startScoring(data.id);
	});

export const ImportSchema = z.object({
	/** Company slug, or null for practice. */
	company: z.string().max(300).nullable(),
	round: RoundSchema,
	date: z.iso.date(),
	kind: z.enum(["mock", "debrief"]),
	text: z.string().min(1).max(500_000),
	you: z.string().min(1).max(100),
	/** The labels in the text that are people. */
	people: z.array(z.string().max(100)).max(100),
});

/** Saves a pasted transcript as a session, starts its score, returns its id. */
export const importTranscript = createServerFn({ method: "POST" })
	.validator(ImportSchema)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { saveSession, startScoring } = await import("./scores.server");
		const { readTranscript, toTurns } = await import(
			"@slothprep/core/transcript"
		);
		const turns = toTurns(readTranscript(data.text, { people: data.people }), {
			you: data.you,
		});
		if (turns.length === 0) {
			throw new Error("This person gives no answers in the transcript.");
		}
		const entry = workspace()
			.companies()
			.find((c) => c.slug === data.company);
		const id = saveSession({
			company: entry?.company ?? "practice",
			role: entry?.role ?? "",
			round: data.round,
			date: data.date,
			source: data.kind,
			questions: turns.length,
			notes: "",
			turns,
		});
		startScoring(id);
		return id;
	});

const getImport = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { localDate } = await import("@slothprep/core/dates");
	return {
		today: localDate(new Date()),
		companies: workspace()
			.companies()
			.map(({ slug, company, role }) => ({ slug, company, role })),
	};
});

export const scoreQuery = (id: string) =>
	queryOptions({
		queryKey: ["files", "score", id],
		queryFn: () => getScore({ data: { id } }),
		staleTime: 0,
		// Until the score is there. The server works on without this page.
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
export const importQuery = queryOptions({
	queryKey: ["files", "import"],
	queryFn: () => getImport(),
	staleTime: 0,
});
