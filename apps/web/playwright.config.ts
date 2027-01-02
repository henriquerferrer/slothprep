import { defineConfig, devices } from "@playwright/test";
import {
	careerOpsDir,
	dataDir,
	FIXTURE,
	PROJECTS,
	type ProjectName,
	repo,
	SCRIPTS,
	stateDir,
	voiceLog,
} from "./e2e/env";

const use: Record<ProjectName, object> = {
	mobile: devices["Pixel 7"],
	desktop: devices["Desktop Chrome"],
	"by-hand": devices["Desktop Chrome"],
};
const names = Object.keys(PROJECTS) as ProjectName[];

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: { trace: "retain-on-failure" },
	projects: names.map((name) => ({
		name,
		[name === "by-hand" ? "testMatch" : "testIgnore"]: [
			"by-hand.spec.ts",
			"assistant.spec.ts",
		],
		use: { ...use[name], baseURL: `http://127.0.0.1:${PROJECTS[name].port}` },
	})),
	webServer: names.map((name) => ({
		command: [
			`rm -rf "${dataDir(name)}"`,
			`mkdir -p "${dataDir(name)}"`,
			`cp -R "${FIXTURE}" "${careerOpsDir(name)}"`,
			`cp "${SCRIPTS}/"*.mjs "${careerOpsDir(name)}/"`,
			`cp e2e/progress.json "${careerOpsDir(name)}/interview-prep/"`,
			"node .output/server/index.mjs",
		].join(" && "),
		port: PROJECTS[name].port,
		reuseExistingServer: false,
		timeout: 60_000,
		env: {
			HOST: "127.0.0.1",
			PORT: String(PROJECTS[name].port),
			CAREER_OPS_DIR: careerOpsDir(name),
			SLOTHPREP_ALLOWED_HOSTS: "phone.test",
			SLOTHPREP_STATE_DIR: stateDir(name),
			SLOTHPREP_CLAUDE: repo("packages/core/test-support/stub-claude.mjs"),
			SLOTHPREP_VOICE: repo("packages/core/test-support/stub-voice.mjs"),
			SLOTHPREP_STUB_VOICE_LOG: voiceLog(name),
		},
	})),
});
