import { interviewerBriefing } from "@slothprep/core/briefing";
import {
	fingerprint,
	gradeSession,
	parseScore,
	type Score,
	scorePath,
	serializeScore,
} from "@slothprep/core/score";
import {
	type Session,
	serializeSession,
	sessionFileName,
} from "@slothprep/core/sessions";
import { env } from "#/env";
import { markBank } from "./bank.server";
import { confidentialNames } from "./mock.server";
import { workspace } from "./open.server";

// Scoring takes up to a few minutes, so it goes on without the page that asked.
const running = new Set<string>();
const failed = new Map<string, string>();

const message = (e: unknown) =>
	e instanceof Error ? e.message : "The score could not be made.";

/** Writes a new session file and never replaces one. Returns its id. */
export function saveSession(session: Session): string {
	const ws = workspace();
	const base = sessionFileName(session).replace(/\.md$/, "");
	let id = base;
	// A score whose session was deleted must not become this one's.
	const taken = (name: string) =>
		[`interview-prep/sessions/${name}.md`, scorePath(name)].some(
			(path) => ws.read(path) !== null,
		);
	for (let n = 2; taken(id); n++) {
		id = `${base}-${n}`;
	}
	ws.write(`interview-prep/sessions/${id}.md`, serializeSession(session), {
		expected: null,
	});
	return id;
}

const sessionOf = (id: string) =>
	workspace()
		.sessions()
		.sessions.find((s) => s.id === id)?.session ?? null;

function readScore(id: string): {
	score: Score | null;
	problem: string | null;
} {
	try {
		const text = workspace().read(scorePath(id));
		return { score: text === null ? null : parseScore(text), problem: null };
	} catch (e) {
		return { score: null, problem: message(e) };
	}
}

export function startScoring(id: string): void {
	const session = sessionOf(id);
	if (!session || running.has(id)) return;
	running.add(id);
	failed.delete(id);
	// Inside, because these files can be unreadable too, and the session is
	// already saved by then.
	const grade = async () => {
		const ws = workspace();
		const company = ws.companies().find((c) => c.sessionIds.includes(id));
		return gradeSession(session, {
			id,
			briefing: interviewerBriefing(ws, company?.slug ?? null),
			model: env.SLOTHPREP_GRADER_MODEL,
			names: confidentialNames(),
		});
	};
	grade()
		.then((score) => {
			workspace().write(scorePath(id), serializeScore(score));
			try {
				markBank(session, score);
			} catch (e) {
				throw new Error(
					`The score is there, but your question bank could not be updated. ${message(e)}`,
				);
			}
		})
		.catch((e) => {
			failed.set(id, message(e));
		})
		.finally(() => running.delete(id));
}

export function scoreState(id: string) {
	const session = sessionOf(id);
	if (!session) return null;
	const { score, problem } = readScore(id);
	return {
		running: running.has(id),
		problem: failed.get(id) ?? problem,
		score,
		/** The session was edited after it was scored. */
		stale: score !== null && score.graded !== fingerprint(session),
		answers: session.turns.filter((t) => t.answer.trim()).length,
		/** To practise for the same company again. */
		company:
			workspace()
				.companies()
				.find((c) => c.sessionIds.includes(id))?.slug ?? null,
	};
}

/** Every session with a readable score. */
export const scoredSessions = () => scores().scored;

/** Scores, and the ids of sessions whose score cannot be read right now. */
export function scores() {
	const { sessions, problems } = workspace().sessions();
	const unreadable = new Set(
		problems.map((p) => p.path.replace(/^.*\/|\.md$/g, "")),
	);
	const scored = sessions.flatMap(({ id, session }) => {
		const { score, problem } = readScore(id);
		if (problem) unreadable.add(id);
		return score ? [{ id, session, score }] : [];
	});
	return { scored, unreadable };
}
