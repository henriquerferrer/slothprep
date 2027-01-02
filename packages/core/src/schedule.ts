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
import { slugify } from "./text";

// What was practised, how it went, and when to do it again. Ratings are worked
// out from results in code; FSRS turns them into dates.

export const RATINGS = ["again", "hard", "good", "easy"] as const;
const RatingSchema = z.enum(RATINGS);
export type RatingName = z.infer<typeof RatingSchema>;

const KindSchema = z.enum([
	"drill",
	"assisted",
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
	/** Drills: the written review found something missing. */
	poor: z.boolean().optional(),
	/** Problems: who solved it. */
	solved: z.enum(["alone", "hint", "no"]).optional(),
	difficulty: z.enum(["easy", "medium", "hard"]).optional(),
	/** Sessions: when the score it comes from was made. */
	scoredAt: z.iso.datetime().optional(),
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

/**
 * Whether the story or deck was deleted since. `null` stands for files that
 * cannot be read right now.
 */
export function isGone(
	item: Pick<Item, "kind"> & { key: string },
	there: {
		stories: readonly string[] | null;
		decks: readonly string[] | null;
	},
): boolean {
	const ids =
		item.kind === "story"
			? there.stories
			: item.kind === "talk"
				? there.decks
				: null;
	return ids !== null && !ids.includes(item.key.slice(item.kind.length + 1));
}

/** A finished attempt in numbers. `missed` counts levels not passed. */
export function attemptResult(
	attempt: Attempt,
	levels: readonly { minutes: number }[],
) {
	const passed = attempt.passed.map((p) => ({
		// A clock set back during a level would make it negative.
		seconds: Math.max(0, p.seconds),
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

/** An item with these results, oldest first, and the date that follows from them. */
function withHistory(item: Omit<Item, "card">, results: Result[]): Item {
	const history = [...results].sort((a, b) => a.at.localeCompare(b.at));
	const card = history.reduce<Card | null>((card, r) => {
		const at = new Date(noonOf(r.at));
		return scheduler.next(card ?? createEmptyCard(at), at, GRADE[r.rating])
			.card;
	}, null);
	return ItemSchema.parse({
		...item,
		card: JSON.parse(JSON.stringify(card)),
		history,
	});
}

/** Adds one result and reschedules. Returns `p` itself if it was counted. */
export function record(
	p: Progress,
	item: { key: string; kind: Kind; title: string; url?: string },
	result: ResultInput,
): Progress {
	const { key, ...rest } = item;
	const old = p.items[key];
	if (old?.history.some((h) => h.ref === result.ref)) return p;
	const history = [...(old?.history ?? []), ResultSchema.parse(result)];
	return {
		...p,
		items: {
			...p.items,
			[key]: withHistory({ ...old, ...rest, history }, history),
		},
	};
}

/** With an assistant it is another exercise, and says nothing about doing it alone. */
export const attemptKey = (a: Pick<Attempt, "assisted" | "drillId">) =>
	`${a.assisted ? "assisted" : "drill"}:${a.drillId}`;

/** Counts attempts that are over, each once, oldest first. */
export function countAttempts(
	before: Progress,
	ended: readonly (Attempt & { finishedAt: string })[],
	drills: readonly {
		id: string;
		title: string;
		levels: readonly { minutes: number }[];
	}[],
	/**
	 * Whether the written review of an attempt found something missing. Null
	 * when it cannot be read, which leaves things as they were.
	 */
	isPoor: (attemptId: string) => boolean | null = () => false,
): Progress {
	return ended.reduce((p, a) => {
		const drill = drills.find((d) => d.id === a.drillId);
		if (!drill) return p;
		const key = attemptKey(a);
		const old = p.items[key]?.history.find((h) => h.ref === a.id);
		const poor = isPoor(a.id) ?? old?.poor ?? false;
		if (old?.at === a.finishedAt && (old.poor ?? false) === poor) return p;
		const result = attemptResult(a, drill.levels);
		return record(
			// It went on in a tab still open, or has been reviewed since.
			old ? withdraw(p, a.id) : p,
			{ key, kind: a.assisted ? "assisted" : "drill", title: drill.title },
			{
				ref: a.id,
				at: a.finishedAt,
				rating: rateDrill(result, { poor }),
				...(poor && { poor }),
				seconds: result.seconds,
				limit: result.limit,
				levels: result.levels,
			},
		);
	}, before);
}

/** Where a problem is kept: with its own name, whatever the name is made of. */
export function problemKey(p: Progress, title: string): string {
	// Signs like + and # tell names apart; dashes and full stops do not.
	const plain = (t: string) =>
		t
			.toLowerCase()
			.replace(/[\s\p{Pd}.,:;!?'’"“”()[\]/_]+/gu, " ")
			.trim();
	const base = `problem:${slugify(title) || "problem"}`;
	let key = base;
	for (let n = 2; ; n++) {
		const taken = p.items[key];
		if (!taken || plain(taken.title) === plain(title)) return key;
		key = `${base}-${n}`;
	}
}

/** Takes back every result with this `ref`, as if it had never been there. */
export function withdraw(p: Progress, ref: string): Progress {
	const had = Object.entries(p.items).filter(([, i]) =>
		i.history.some((h) => h.ref === ref),
	);
	if (had.length === 0) return p;
	const items = { ...p.items };
	for (const [key, item] of had) {
		const left = item.history.filter((h) => h.ref !== ref);
		if (left.length > 0) items[key] = withHistory(item, left);
		else delete items[key];
	}
	return { ...p, items };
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
