import { MAX_SLIDE_TEXT, MAX_SLIDES } from "@slothprep/core/deck";
import { TalkPartsSchema } from "@slothprep/core/talk-setup";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const DeckId = z
	.string()
	.min(1)
	.max(200)
	.regex(/^[^/\\]+$/);
const SlidesSchema = z
	.array(
		z.object({
			title: z.string().max(2000),
			body: z.string().max(MAX_SLIDE_TEXT),
			notes: z.string().max(MAX_SLIDE_TEXT),
		}),
	)
	.min(1)
	.max(MAX_SLIDES);

const getDecks = createServerFn({ method: "GET" }).handler(async () => {
	const { allDecks } = await import("./talks.server");
	return allDecks();
});
export const decksQuery = queryOptions({
	queryKey: ["files", "decks"],
	queryFn: () => getDecks(),
	staleTime: 0,
});

const getDeck = createServerFn({ method: "GET" })
	.validator(z.object({ id: DeckId }))
	.handler(async ({ data }) => {
		const { oneDeck } = await import("./talks.server");
		return oneDeck(data.id);
	});
export const deckQuery = (id: string) =>
	queryOptions({
		queryKey: ["files", "deck", id],
		queryFn: () => getDeck({ data: { id } }),
		staleTime: 0,
	});
export type PageDeck = NonNullable<Awaited<ReturnType<typeof getDeck>>>;

/** With the pictures that some programs write into it. */
const MAX_FILE = 50_000_000;

export const saveDeck = createServerFn({ method: "POST" })
	.validator(
		z.object({
			/** Null for a new one. */
			id: DeckId.nullable(),
			// putDeck says in words what is too long.
			text: z.string().min(1).max(MAX_FILE),
			/** What the file said when it was opened. */
			before: z.string().max(MAX_FILE).nullable(),
		}),
	)
	.handler(async ({ data }) => {
		const { putDeck } = await import("./talks.server");
		return putDeck(data.id, data.text, data.before);
	});

export const askPanel = createServerFn({ method: "POST" })
	.validator(
		z.object({
			slides: SlidesSchema,
			audience: z.string().max(500),
			parts: TalkPartsSchema,
			slide: z.number().int().min(0).max(300),
			ended: z.boolean(),
		}),
	)
	.handler(async ({ data }) => {
		const { panelQuestion } = await import("@slothprep/core/presentation");
		const { env } = await import("#/env");
		return panelQuestion(data, { model: env.SLOTHPREP_INTERVIEWER_MODEL });
	});

export const saveTalk = createServerFn({ method: "POST" })
	.validator(
		z.object({
			/** Made by the page, so the same talk sent twice is kept once. */
			id: z.uuid(),
			deck: DeckId,
			minutes: z.number().min(1).max(180),
			audience: z.string().max(500),
			slides: SlidesSchema,
			parts: TalkPartsSchema,
		}),
	)
	.handler(async ({ data }) => {
		const { saveTalk } = await import("./talks.server");
		saveTalk(data);
	});

const TalkId = z.object({ id: z.uuid() });

export const startTalkReview = createServerFn({ method: "POST" })
	.validator(TalkId)
	.handler(async ({ data }) => {
		const { startTalkReview } = await import("./talks.server");
		startTalkReview(data.id);
	});

const getTalk = createServerFn({ method: "GET" })
	.validator(z.object({ id: z.string().max(100) }))
	.handler(async ({ data }) => {
		const { talkReport } = await import("./talks.server");
		return talkReport(data.id);
	});
export type Report = NonNullable<Awaited<ReturnType<typeof getTalk>>>;
export const talkQuery = (id: string) =>
	queryOptions({
		queryKey: ["files", "talk", id],
		queryFn: () => getTalk({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.running ? 1500 : false),
	});
