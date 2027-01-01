import { openWorkspace } from "@slothprep/core/workspace";
import { env } from "#/env";

export const workspace = () => openWorkspace(env.CAREER_OPS_DIR);

/** For pages that only use stories: an unreadable bank is not their problem. */
export function storiesIfReadable() {
	try {
		return workspace().stories();
	} catch {
		return { stories: [], problems: [] };
	}
}
