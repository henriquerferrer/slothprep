import { createHash } from "node:crypto";
import type { Story } from "@slothprep/core/stories";
import { openWorkspace } from "@slothprep/core/workspace";
import { env } from "#/env";

export const workspace = () => openWorkspace(env.CAREER_OPS_DIR);

/** Names what a story says now, to notice a change between read and save. */
export const versionOf = ({ line: _, ...story }: Story) =>
	createHash("sha256").update(JSON.stringify(story)).digest("hex").slice(0, 16);
