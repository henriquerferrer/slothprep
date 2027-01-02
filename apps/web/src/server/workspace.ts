import { StoryPatchSchema } from "@slothprep/core/stories";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Thin server functions over core's workspace. Node-only modules are imported
// inside each handler so they never reach the browser bundle.

const Id = z.object({ id: z.string().min(1).max(300) });

const getToday = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace, storiesIfReadable } = await import("./open.server");
	const { coverage } = await import("@slothprep/core/stories");
	const { daysBetween, localDate } = await import("@slothprep/core/dates");
	const ws = workspace();
	const today = localDate(new Date());
	const companies = ws.companies();
	const upcoming = companies
		.flatMap((c) =>
			c.interviews.flatMap((i) =>
				i.open && (!i.at || daysBetween(today, i.at) >= 0)
					? [
							{
								slug: c.slug,
								company: c.company,
								role: c.role,
								round: i.round,
								at: i.at,
								when: i.when,
								inDays: i.at ? daysBetween(today, i.at) : null,
								notes: i.notes,
								hasPrep: c.prep !== null,
							},
						]
					: [],
			),
		)
		// Those without a date slothprep can read go last, in file order.
		.sort((a, b) => (a.at ?? "9999").localeCompare(b.at ?? "9999"));
	const { stories, problems } = storiesIfReadable();
	const { sessions } = ws.sessions();
	const { dueItems, isGone, schedule } = await import(
		"@slothprep/core/schedule"
	);
	const { readiness } = await import("@slothprep/core/readiness");
	const { drillRoom } = await import("./drills.server");
	const { readProgress } = await import("./progress.server");
	const { progress, problem } = readProgress();
	const talks = ws.decks();
	const there = {
		stories: stories.length > 0 ? stories.map((s) => s.id) : null,
		decks: talks.problems.length > 0 ? null : talks.decks.map((d) => d.id),
	};
	const gone = (i: Parameters<typeof isGone>[0]) => isGone(i, there);
	const fresh = drillRoom().drills.find(
		(d) => progress && !progress.items[`drill:${d.id}`],
	);
	return {
		progressProblem: problem,
		due: progress && dueItems(progress, today).filter((i) => !gone(i)),
		/** The next date something comes back, when nothing is due now. */
		nextDue:
			(progress &&
				schedule(progress).find((i) => i.due > today && !gone(i))?.due) ??
			null,
		fresh: fresh ? { id: fresh.id, title: fresh.title } : null,
		readiness: progress && readiness(progress),
		upcoming,
		storyCount: stories.length,
		gaps: coverage(stories).filter((c) => c.storyIds.length === 0),
		hiddenStories: problems.length,
		unreadable: ws.problems(),
		recent: sessions.slice(0, 3).map(({ id, session }) => ({
			id,
			company: session.company,
			round: session.round,
			date: session.date,
			questions: session.turns.length,
		})),
	};
});

const getStories = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { coverage } = await import("@slothprep/core/stories");
	const { stories, problems } = workspace().stories();
	return { stories, problems, coverage: coverage(stories) };
});

const getStory = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { versionOf } = await import("@slothprep/core/story-edit");
		const story = workspace()
			.stories()
			.stories.find((s) => s.id === data.id);
		return story ? { story, version: versionOf(story) } : null;
	});

export const saveStory = createServerFn({ method: "POST" })
	.validator(
		Id.extend({
			version: z.string(),
			opened: z.object({
				title: z.string(),
				situation: z.string(),
				task: z.string(),
				action: z.string(),
				result: z.string(),
				reflection: z.string(),
			}),
			patch: StoryPatchSchema,
		}),
	)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { saveStoryEdit } = await import("@slothprep/core/story-edit");
		return saveStoryEdit(workspace(), data);
	});

const getCompanies = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const ws = workspace();
	return {
		notes: ws.notes(),
		companies: ws.companies().map((c) => ({
			slug: c.slug,
			company: c.company,
			role: c.role,
			status: c.status,
			score: c.report?.score ?? null,
			rounds: c.prep?.rounds.length ?? null,
			sessions: c.sessionIds.length,
		})),
	};
});

const getCompany = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace, storiesIfReadable } = await import("./open.server");
		const { slugify } = await import("@slothprep/core/text");
		const ws = workspace();
		const company = ws.companies().find((c) => c.slug === data.id);
		if (!company) return null;
		const { stories } = storiesIfReadable();
		const { sessions } = ws.sessions();
		const { askedAt } = await import("./bank.server");
		return {
			...company,
			asked: askedAt(company.company),
			plan: (company.report?.plan ?? []).map((p) => ({
				...p,
				storyId:
					stories.find((s) => slugify(s.title) === slugify(p.story))?.id ??
					null,
			})),
			sessions: sessions
				.filter((s) => company.sessionIds.includes(s.id))
				.map(({ id, session }) => ({
					id,
					round: session.round,
					date: session.date,
					questions: session.turns.length,
				})),
		};
	});

const getBank = createServerFn({ method: "GET" }).handler(async () => {
	const { questionBank } = await import("./bank.server");
	return questionBank();
});

/** What career-ops says about the figures in a story. Null without its script. */
const getFigures = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { storyFigures } = await import("@slothprep/core/career-ops-scripts");
		const ws = workspace();
		const story = ws.stories().stories.find((s) => s.id === data.id);
		return story ? storyFigures(ws.root, story.title) : null;
	});

/** What came up this week, as career-ops counts it. Null without its script. */
const getWeek = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { weekDigest } = await import("@slothprep/core/career-ops-scripts");
	return weekDigest(workspace().root);
});

const getNote = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const ws = workspace();
		const note = ws.notes().find((n) => n.id === data.id);
		if (!note) {
			// A link in a note may point at a company's prep file.
			const company = ws.companies().some((c) => c.slug === data.id);
			return company ? { company: data.id } : null;
		}
		const text = ws.read(`interview-prep/${note.id}.md`) ?? "";
		return { company: null, ...note, body: text.replace(/^#\s+.+$/m, "") };
	});

const getHistory = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { scoredSessions } = await import("./scores.server");
	const { designOf, isPartial } = await import("@slothprep/core/score");
	const { sessions, problems } = workspace().sessions();
	// Oldest first, for the levels over time.
	const scored = scoredSessions().sort(
		(a, b) =>
			a.session.date.localeCompare(b.session.date) ||
			a.score.at.localeCompare(b.score.at),
	);
	const levels = (some: typeof scored) =>
		some
			// Levels of different rubrics do not compare.
			.filter(
				(s) => s.score.rubric.version === some.at(-1)?.score.rubric.version,
			)
			.slice(-8)
			.map(({ id, session, score }) => ({
				id,
				date: session.date,
				dimensions: score.dimensions.map(({ id, label, level }) => ({
					id,
					label,
					level,
				})),
			}));
	return {
		problems,
		sessions: sessions.map(({ id, session }) => ({
			id,
			company: session.company,
			role: session.role,
			round: session.round,
			date: session.date,
			source: session.source,
			questions: session.turns.length,
			design: designOf(session),
		})),
		scored: levels(scored.filter((s) => designOf(s.session) === null)),
		designs: levels(
			scored.filter(
				(s) => designOf(s.session) !== null && !isPartial(s.session),
			),
		),
	};
});

const getSession = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const { designOf } = await import("@slothprep/core/score");
		const entry = workspace()
			.sessions()
			.sessions.find((s) => s.id === data.id);
		if (!entry) return null;
		const {
			company,
			role,
			round,
			date,
			source,
			interviewer_role,
			turns,
			notes,
			answer_seconds,
		} = entry.session;
		return {
			id: entry.id,
			company,
			role,
			round,
			date,
			source,
			interviewer: interviewer_role ?? null,
			turns,
			notes: notes ?? "",
			/** Only from a system design: its problem and the time for each step. */
			design: designOf(entry.session),
			seconds: z.array(z.number()).safeParse(answer_seconds).data ?? null,
		};
	});

// Files can change under us at any time (an editor, Claude Code), so nothing is
// treated as fresh.
const files = <T>(key: readonly string[], queryFn: () => Promise<T>) =>
	queryOptions({ queryKey: ["files", ...key], queryFn, staleTime: 0 });

export const todayQuery = files(["today"], () => getToday());
export const storiesQuery = files(["stories"], () => getStories());
export const storyQuery = (id: string) =>
	files(["stories", id], () => getStory({ data: { id } }));
export const companiesQuery = files(["companies"], () => getCompanies());
export const companyQuery = (id: string) =>
	files(["companies", id], () => getCompany({ data: { id } }));
export const bankQuery = files(["bank"], () => getBank());
export const figuresQuery = (id: string) =>
	files(["figures", id], () => getFigures({ data: { id } }));
export const weekQuery = files(["week"], () => getWeek());
export const noteQuery = (id: string) =>
	files(["notes", id], () => getNote({ data: { id } }));
export const historyQuery = files(["history"], () => getHistory());
export const sessionQuery = (id: string) =>
	files(["history", id], () => getSession({ data: { id } }));
