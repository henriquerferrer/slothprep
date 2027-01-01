import { createHash } from "node:crypto";
import { openWorkspace } from "@slothprep/core/workspace";
import { env } from "#/env";

export const workspace = () => openWorkspace(env.CAREER_OPS_DIR);

/** Names one exact state of a file, to notice a change between read and save. */
export const versionOf = (text: string) =>
	createHash("sha256").update(text).digest("hex").slice(0, 16);
