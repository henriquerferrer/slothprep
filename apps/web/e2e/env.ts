import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const repo = (p: string) =>
	fileURLToPath(new URL(`../../../${p}`, import.meta.url));

export const FIXTURE = repo("fixtures/career-ops");
/** Stand-ins for the scripts of career-ops that slothprep runs. */
export const SCRIPTS = repo("packages/core/test-support/career-ops-scripts");

// Each project gets its own server and its own copy of the fictional fixture,
// so a test that saves never touches the repo or the other project.
export const PROJECTS = {
	mobile: { port: 4173 },
	desktop: { port: 4174 },
	"by-hand": { port: 4175 },
} as const;
export type ProjectName = keyof typeof PROJECTS;

export const dataDir = (project: string) =>
	join(tmpdir(), "slothprep-e2e", project);
export const stateDir = (project: string) => join(dataDir(project), "state");
/** What the stand-in speech program was asked to do. */
export const voiceLog = (project: string) =>
	join(dataDir(project), "voice.log");
export const careerOpsDir = (project: string) =>
	join(dataDir(project), "career-ops");
