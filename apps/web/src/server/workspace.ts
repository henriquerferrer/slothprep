import { StoryPatchSchema } from "@slothprep/core/stories";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Thin server functions over core's workspace. Node-only modules are imported
// inside each handler so they never reach the browser bundle.

const Id = z.object({ id: z.string().min(1).max(300) });

const getToday = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { coverage } = await import("@slothprep/core/stories");
	const { daysBetween, localDate } = await import("@slothprep/core/dates");
	const ws = workspace();
	const today = localDate(new Date());
	const companies = ws.companies();
	const upcoming = companies
		.flatMap((c) =>
			c.interviews.flatMap((i) =>
				i.open && i.at && daysBetween(today, i.at) >= 0
					? [
							{
								slug: c.slug,
								company: c.company,
								role: c.role,
								round: i.round,
								at: i.at,
								inDays: daysBetween(today, i.at),
								notes: i.notes,
								hasPrep: c.prep !== null,
							},
						]
					: [],
			),
		)
		.sort((a, b) => a.at.localeCompare(b.at));
	const { stories, problems } = ws.stories();
	const { sessions } = ws.sessions();
	return {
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
		const { workspace, versionOf } = await import("./open.server");
		const story = workspace()
			.stories()
			.stories.find((s) => s.id === data.id);
		return story ? { story, version: versionOf(story) } : null;
	});

/**
 * Saves only if this story still reads as it did when editing began. Otherwise
 * returns its current version, so the edit can be repeated knowingly.
 */
export const saveStory = createServerFn({ method: "POST" })
	.validator(Id.extend({ version: z.string(), patch: StoryPatchSchema }))
	.handler(async ({ data }) => {
		const { workspace, versionOf } = await import("./open.server");
		const { STORY_BANK } = await import("@slothprep/core/workspace");
		const { parseStoryBank, updateStory } = await import(
			"@slothprep/core/stories"
		);
		const ws = workspace();
		const text = ws.read(STORY_BANK);
		const story =
			text === null
				? undefined
				: parseStoryBank(text).stories.find((s) => s.id === data.id);
		if (text === null || !story) {
			throw new Error(
				"This story is no longer in your story bank. Copy what you need from here before you leave.",
			);
		}
		if (versionOf(story) !== data.version) {
			return { saved: false as const, version: versionOf(story) };
		}
		ws.write(STORY_BANK, updateStory(text, data.id, data.patch), {
			expected: text,
		});
		return { saved: true as const };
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
		const { workspace } = await import("./open.server");
		const { slugify } = await import("@slothprep/core/text");
		const ws = workspace();
		const company = ws.companies().find((c) => c.slug === data.id);
		if (!company) return null;
		const { stories } = ws.stories();
		const { sessions } = ws.sessions();
		return {
			...company,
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

const getNote = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const ws = workspace();
		const note = ws.notes().find((n) => n.id === data.id);
		if (!note) return null;
		const text = ws.read(`interview-prep/${note.id}.md`) ?? "";
		return { ...note, body: text.replace(/^#\s+.+$/m, "") };
	});

const getHistory = createServerFn({ method: "GET" }).handler(async () => {
	const { workspace } = await import("./open.server");
	const { sessions, problems } = workspace().sessions();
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
		})),
	};
});

const getSession = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { workspace } = await import("./open.server");
		const entry = workspace()
			.sessions()
			.sessions.find((s) => s.id === data.id);
		if (!entry) return null;
		const { company, role, round, date, source, interviewer_role, turns } =
			entry.session;
		return {
			id: entry.id,
			company,
			role,
			round,
			date,
			source,
			interviewer: interviewer_role ?? null,
			turns,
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
export const noteQuery = (id: string) =>
	files(["notes", id], () => getNote({ data: { id } }));
export const historyQuery = files(["history"], () => getHistory());
export const sessionQuery = (id: string) =>
	files(["history", id], () => getSession({ data: { id } }));
