import { NAMES_FILE, parseNames } from "@slothprep/core/briefing";
import { openChat } from "@slothprep/core/claude";
import { INTERVIEWER_SYSTEM, openMocks } from "@slothprep/core/mock";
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

/** Turns a callback that is given parts into something to loop over. */
export async function* partsOf<P, T>(
	run: (onPart: (part: P) => void) => Promise<T>,
): AsyncGenerator<{ part: P } | { done: T }> {
	const parts: P[] = [];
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
		const part = parts.shift();
		if (part !== undefined) yield { part };
		else {
			await new Promise<void>((r) => {
				wake = r;
			});
		}
	}
	yield { done: await result };
}
