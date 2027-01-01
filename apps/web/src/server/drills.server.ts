import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DraftRefusedError, openAttempts } from "@slothprep/core/attempts";
import { loadDrills } from "@slothprep/core/drills";
import { env } from "#/env";

// The server runs from apps/web in development and production alike, but not
// from a path that is known once it is bundled.
export function repoRoot(): string {
	let dir = process.cwd();
	while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
		const up = dirname(dir);
		if (up === dir) throw new Error("Start slothprep from inside its folder.");
		dir = up;
	}
	return dir;
}

function open() {
	const root = repoRoot();
	const drills = loadDrills(join(root, "drills"));
	const attempts = openAttempts(stateDir(), drills);
	return { drills, attempts };
}

/** A relative folder is meant from where .env is. */
export const stateDir = () =>
	resolve(repoRoot(), env.SLOTHPREP_STATE_DIR ?? ".slothprep");

let opened: ReturnType<typeof open> | undefined;
export const drillRoom = () => {
	opened ??= open();
	return opened;
};

/** Why the code was not taken. Throws anything else, which can be retried. */
export function refusalOf(e: unknown): string {
	if (e instanceof DraftRefusedError) return e.message;
	throw e;
}
