import { NAMES_FILE, parseNames } from "@slothprep/core/briefing";
import { openChat } from "@slothprep/core/claude";
import {
	INTERVIEWER_SYSTEM,
	type Mock,
	openMocks,
	toSession,
} from "@slothprep/core/mock";
import { serializeSession, sessionFileName } from "@slothprep/core/sessions";
import { env } from "#/env";
import { stateDir } from "./drills.server";
import { workspace } from "./open.server";

let opened: ReturnType<typeof openMocks> | undefined;
export const mockRoom = () => {
	opened ??= openMocks(stateDir(), {
		chat: () =>
			openChat({
				system: INTERVIEWER_SYSTEM,
				model: env.SLOTHPREP_INTERVIEWER_MODEL,
			}),
	});
	return opened;
};

export const confidentialNames = (): string[] =>
	parseNames(workspace().read(NAMES_FILE) ?? "");

/** Writes the interview to career-ops once. Returns its session id. */
export function saveInterview(mock: Mock): string | null {
	if (mock.sessionId) return mock.sessionId;
	const session = toSession(mock);
	if (session.turns.length === 0) return null;
	const ws = workspace();
	const base = sessionFileName(session).replace(/\.md$/, "");
	let id = base;
	for (let n = 2; ws.read(`interview-prep/sessions/${id}.md`) !== null; n++) {
		id = `${base}-${n}`;
	}
	ws.write(`interview-prep/sessions/${id}.md`, serializeSession(session), {
		expected: null,
	});
	mockRoom().saved(mock.id, id);
	return id;
}

/** Turns a callback that is given parts into something to loop over. */
export async function* partsOf<T>(
	run: (onPart: (part: string) => void) => Promise<T>,
): AsyncGenerator<{ text: string } | { done: T }> {
	const parts: string[] = [];
	let wake = () => {};
	let finished = false;
	const result = run((part) => {
		parts.push(part);
		wake();
	}).finally(() => {
		finished = true;
		wake();
	});
	// Handled below; this only stops Node from calling it unhandled meanwhile.
	result.catch(() => {});
	while (!finished || parts.length > 0) {
		if (parts.length === 0) {
			await new Promise<void>((r) => {
				wake = r;
			});
			continue;
		}
		yield { text: parts.splice(0).join("") };
	}
	yield { done: await result };
}
