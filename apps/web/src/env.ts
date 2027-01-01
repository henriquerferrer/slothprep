import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	server: {
		// Absolute path to a career-ops checkout. Unset is a valid state: the app
		// shows how to connect one instead of failing.
		CAREER_OPS_DIR: z.string().min(1).optional(),
		// Where drill attempts are kept. Defaults to .slothprep/ in this repo.
		SLOTHPREP_STATE_DIR: z.string().min(1).optional(),
		// Claude models: the interviewer has to be quick, the grader careful.
		SLOTHPREP_INTERVIEWER_MODEL: z.string().min(1).default("sonnet"),
		SLOTHPREP_GRADER_MODEL: z.string().min(1).default("opus"),
		// A program to use instead of voice/sidecar.py, for tests.
		SLOTHPREP_VOICE: z.string().min(1).optional(),
		SERVER_URL: z.url().optional(),
	},
	clientPrefix: "VITE_",
	client: {},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
