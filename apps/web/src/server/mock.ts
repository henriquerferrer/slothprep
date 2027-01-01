import type { Mock } from "@slothprep/core/mock";
import { MockSetupSchema } from "@slothprep/core/mock-setup";
import { type Round, RoundSchema } from "@slothprep/core/sessions";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(100) });

/** The interview without the briefing, which the page has no use for. */
const forPage = ({ briefing: _, ...mock }: Mock) => mock;
export type PageMock = ReturnType<typeof forPage>;

const getSetup = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { mockRoom, confidentialNames } = await import("./mock.server");
	const { localDay } = await import("@slothprep/core/dates");
	const { voiceInstalled } = await import("./voice.server");
	return {
		companies: workspace()
			.companies()
			.map(({ slug, company, role }) => ({ slug, company, role })),
		names: confidentialNames().length,
		voice: voiceInstalled(),
		unfinished: mockRoom()
			.list()
			.filter((m) => !m.sessionId && m.turns.some((t) => t.answer !== null))
			.map(({ id, setup, startedAt }) => ({
				id,
				company: setup.company,
				round: setup.round,
				startedOn: localDay(startedAt),
			})),
	};
});

const getBriefing = createServerFn({ method: "GET" })
	.validator(
		z.object({ slug: z.string().max(300).nullable(), round: RoundSchema }),
	)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { confidentialNames } = await import("./mock.server");
		const { voiceBriefing } = await import("@slothprep/core/briefing");
		return voiceBriefing(
			workspace(),
			{ ...data, questions: 5, minutes: 30 },
			confidentialNames(),
		);
	});

const getNames = createServerFn({ method: "GET" }).handler(async () => {
	const { confidentialNames } = await import("./mock.server");
	return confidentialNames();
});

export const saveNames = createServerFn({ method: "POST" })
	.validator(z.object({ names: z.array(z.string().max(200)).max(200) }))
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { NAMES_FILE, serializeNames } = await import(
			"@slothprep/core/briefing"
		);
		workspace().write(NAMES_FILE, serializeNames(data.names));
	});

export const startMock = createServerFn({ method: "POST" })
	.validator(
		z.object({
			slug: z.string().max(300).nullable(),
			setup: MockSetupSchema.omit({ company: true, role: true }),
			delivery: z.enum(["typed", "spoken"]),
		}),
	)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { mockRoom } = await import("./mock.server");
		const { interviewerBriefing } = await import("@slothprep/core/briefing");
		const ws = workspace();
		const entry = ws.companies().find((c) => c.slug === data.slug);
		const { id } = mockRoom().start(
			{
				...data.setup,
				company: entry?.company ?? "",
				role: entry?.role ?? "",
			},
			interviewerBriefing(ws, entry?.slug ?? null),
			data.delivery,
		);
		if (data.delivery === "spoken") {
			const { warmVoice } = await import("./voice.server");
			warmVoice();
		}
		return id;
	});

const getMock = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { mockRoom, confidentialNames } = await import("./mock.server");
		const mock = mockRoom().get(data.id);
		const { voiceInstalled } = await import("./voice.server");
		return (
			mock && {
				mock: forPage(mock),
				names: confidentialNames(),
				voice: voiceInstalled(),
			}
		);
	});

export const answerMock = createServerFn({ method: "POST" })
	.validator(
		Id.extend({
			/** Position of the question the page shows. */
			turn: z.number().int().min(0),
			text: z.string().max(50_000),
			// Any length: a page can stay open for days, or the clock can be set.
			seconds: z.number(),
			spoken: z.boolean().default(false),
		}),
	)
	.handler(async ({ data }) => {
		const { mockRoom } = await import("./mock.server");
		return forPage(
			mockRoom().answer(
				data.id,
				data.text,
				data.seconds,
				data.turn,
				data.spoken,
			),
		);
	});

export interface Said {
	text: string;
	/** 16 bit mono at SPEECH_RATE, base64. */
	sound: string | null;
	/** Why it is not spoken. The text still comes. */
	problem: string | null;
	mock: PageMock | null;
}

/** The interviewer's next words as they come, then the interview as it is. */
export const speakNext = createServerFn({ method: "POST" })
	.validator(Id.extend({ aloud: z.boolean().default(false) }))
	.handler(async function* ({ data }): AsyncGenerator<Said> {
		const { mockRoom, partsOf } = await import("./mock.server");
		const { aloud, hush } = await import("./voice.server");
		const { id } = data;
		const nothing = { text: "", sound: null, problem: null, mock: null };
		let ended = false;
		try {
			for await (const p of partsOf<Partial<Said>, Mock>((on) =>
				data.aloud
					? aloud(id, on, (onText) => mockRoom().next(id, onText))
					: mockRoom().next(id, (text) => on({ text })),
			)) {
				yield "part" in p
					? { ...nothing, ...p.part }
					: { ...nothing, mock: forPage(p.done) };
			}
			ended = true;
		} finally {
			// The page was left in the middle of a sentence.
			if (data.aloud && !ended) hush();
		}
	});

/** Ends the interview, saves it once and starts its score. Null when nothing was answered. */
export const finishMock = createServerFn({ method: "POST" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { mockRoom } = await import("./mock.server");
		const { saveSession, startScoring } = await import("./scores.server");
		const { toSession } = await import("@slothprep/core/mock");
		const mock = mockRoom().finish(data.id);
		if (mock.sessionId) return mock.sessionId;
		const session = toSession(mock);
		if (session.turns.length === 0) return null;
		const id = saveSession(session);
		mockRoom().saved(mock.id, id);
		startScoring(id);
		return id;
	});

const mock = <T>(key: readonly string[], queryFn: () => Promise<T>) =>
	queryOptions({ queryKey: ["mock", ...key], queryFn, staleTime: 0 });
export const setupQuery = mock(["setup"], () => getSetup());
export const namesQuery = mock(["names"], () => getNames());
export const mockQuery = (id: string) =>
	mock(["one", id], () => getMock({ data: { id } }));
export const briefingQuery = (slug: string | null, round: Round) =>
	queryOptions({
		queryKey: ["files", "briefing", slug, round],
		queryFn: () => getBriefing({ data: { slug, round } }),
		staleTime: 0,
	});
