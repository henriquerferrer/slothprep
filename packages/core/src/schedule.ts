import {
	type Card,
	createEmptyCard,
	fsrs,
	type Grade,
	Rating,
	State,
} from "ts-fsrs";
import { z } from "zod";
import type { Attempt } from "./attempts";
import { localDay } from "./dates";

// What was practised, how it went, and when to do it again. Ratings are worked
// out from results in code; FSRS turns them into dates.

export const RATINGS = ["again", "hard", "good", "easy"] as const;
const RatingSchema = z.enum(RATINGS);
export type RatingName = z.infer<typeof RatingSchema>;

const KindSchema = z.enum([
	"drill",
	"problem",
	"story",
	"question",
	"design",
	"talk",
	"mock",
]);
export type Kind = z.infer<typeof KindSchema>;

const CardSchema = z.looseObject({
	due: z.iso.datetime(),
	stability: z.number(),
	difficulty: z.number(),
	scheduled_days: z.number(),
	learning_steps: z.number(),
	reps: z.number(),
	lapses: z.number(),
	state: z.enum(State),
	last_review: z.iso.datetime().optional(),
});

const ResultSchema = z.looseObject({
	/** What produced it. The same one is never counted twice. */
	ref: z.string().min(1),
	at: z.iso.datetime(),
	rating: RatingSchema,
	seconds: z.number().nonnegative(),
	limit: z.number().positive().optional(),
	/** Drills: each passed level. */
	levels: z
		.array(z.object({ seconds: z.number(), limit: z.number() }))
		.optional(),
	/** Problems: who solved it. */
	solved: z.enum(["alone", "hint", "no"]).optional(),
	difficulty: z.enum(["easy", "medium", "hard"]).optional(),
});
export type ResultInput = z.input<typeof ResultSchema>;
export type Result = z.infer<typeof ResultSchema>;

const ItemSchema = z.looseObject({
	kind: KindSchema,
	title: z.string().min(1),
	/** Where a problem can be found. */
	url: z.url({ protocol: /^https?$/ }).optional(),
	card: CardSchema,
	history: z.array(ResultSchema),
});
export type Item = z.infer<typeof ItemSchema>;

export const ProgressSchema = z.looseObject({
	version: z.literal(1),
	items: z.record(z.string(), ItemSchema),
});
export type Progress = z.infer<typeof ProgressSchema>;

const NewerSchema = z.looseObject({ version: z.number().gt(1) });

export class ProgressFormatError extends Error {
	override name = "ProgressFormatError";
}

export const emptyProgress = (): Progress => ({ version: 1, items: {} });

export function parseProgress(text: string): Progress {
	try {
		const json: unknown = JSON.parse(text);
		if (NewerSchema.safeParse(json).success) {
			throw new ProgressFormatError(
				"progress.json was written by a newer slothprep. Update this one to use it.",
			);
		}
		return ProgressSchema.parse(json);
	} catch (e) {
		if (e instanceof ProgressFormatError) throw e;
		throw new ProgressFormatError(
			"progress.json is damaged. Restore it from a backup, or rename it to start again.",
		);
	}
}

const lower = (r: RatingName): RatingName =>
	RATINGS[Math.max(0, RATINGS.indexOf(r) - 1)] ?? "again";

/** A finished attempt in numbers. `missed` counts levels not passed. */
export function attemptResult(
	attempt: Attempt,
	levels: readonly { minutes: number }[],
) {
	const passed = attempt.passed.map((p) => ({
		seconds: p.seconds,
		limit: (levels[p.level - 1]?.minutes ?? 0) * 60,
	}));
	return {
		levels: passed,
		missed: levels.length - passed.length,
		seconds: passed.reduce((n, l) => n + l.seconds, 0),
		limit: levels.reduce((n, l) => n + l.minutes * 60, 0),
	};
}

export function rateDrill(
	result: ReturnType<typeof attemptResult>,
	{ poor = false }: { poor?: boolean } = {},
): RatingName {
	const rating =
		result.missed >= 2
			? "again"
			: result.missed === 1
				? "hard"
				: result.levels.every((l) => l.seconds <= l.limit)
					? "easy"
					: "good";
	return poor ? lower(rating) : rating;
}

export function rateProblem(r: {
	solved: "alone" | "hint" | "no";
	seconds: number;
	limit: number;
}): RatingName {
	if (r.solved === "no") return "again";
	if (r.solved === "hint" || r.seconds > r.limit) return "hard";
	return r.seconds <= r.limit / 2 ? "easy" : "good";
}

const GRADE: Record<RatingName, Grade> = {
	again: Rating.Again,
	hard: Rating.Hard,
	good: Rating.Good,
	easy: Rating.Easy,
};
// Whole days only, and never so far off that the interviews are over.
const scheduler = fsrs({
	request_retention: 0.9,
	maximum_interval: 42,
	enable_fuzz: false,
	enable_short_term: false,
});

// FSRS counts days in UTC. Noon of the local calendar day keeps its days the
// same as the user's, in every time zone and across clock changes.
const noonOf = (moment: string) => `${localDay(moment)}T12:00:00.000Z`;

/** Adds one result and reschedules. Returns `p` itself if it was counted. */
export function record(
	p: Progress,
	item: { key: string; kind: Kind; title: string; url?: string },
	result: ResultInput,
): Progress {
	const old = p.items[item.key];
	if (old?.history.some((h) => h.ref === result.ref)) return p;
	const last = old?.card.last_review ?? "";
	const day = noonOf(result.at);
	// A result can turn up late; it never moves the schedule back.
	const at = new Date([day, last].sort().at(-1) ?? day);
	const card = (old?.card ?? createEmptyCard(at)) as Card;
	const next = scheduler.next(card, at, GRADE[result.rating]).card;
	const { key, ...rest } = item;
	return {
		...p,
		items: {
			...p.items,
			[key]: ItemSchema.parse({
				...old,
				...rest,
				card: JSON.parse(JSON.stringify(next)),
				history: [...(old?.history ?? []), result],
			}),
		},
	};
}

export interface DueItem {
	key: string;
	kind: Kind;
	title: string;
	url: string | null;
	/** Local calendar day. */
	due: string;
	last: RatingName | null;
}

const asDue = (key: string, i: Item): DueItem => ({
	key,
	kind: i.kind,
	title: i.title,
	url: i.url ?? null,
	due: i.card.due.slice(0, 10),
	last: i.history.at(-1)?.rating ?? null,
});

/** What is due by the end of `today`, longest overdue first. */
export function dueItems(p: Progress, today: string): DueItem[] {
	return schedule(p).filter((i) => i.due <= today);
}

/** Everything that comes back, in order. A mock counts but does not return. */
export function schedule(p: Progress): DueItem[] {
	return Object.entries(p.items)
		.filter(([, i]) => i.kind !== "mock")
		.map(([key, i]) => asDue(key, i))
		.sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key));
}
