import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";
import { z } from "zod";
import { gradeSession } from "../src/score";
import { SessionSchema } from "../src/sessions";

// Runs the real grader over fictional transcripts whose grades are known. Run
// it after changing the rubric, the prompt or the model: `just evals`.

const MODEL = process.env.SLOTHPREP_GRADER_MODEL || "opus";
const AGREEMENT = 0.85;

const Range = z.tuple([z.number(), z.number()]);
const CaseSchema = z.object({
	about: z.string(),
	expect: z.object({
		call: z.enum(["hire", "no-hire"]),
		levels: z.record(z.string(), Range),
		answers: z.record(z.string(), z.array(z.string())).default({}),
	}),
	briefing: z.string(),
	session: SessionSchema,
});

const dir = fileURLToPath(new URL("../../../evals/grader/", import.meta.url));
const report: string[] = [];
let checks = 0;
let agreed = 0;
let dropped = 0;

const check = (what: string, ok: boolean, got: unknown) => {
	checks++;
	if (ok) agreed++;
	else report.push(`    differs: ${what}, got ${got}`);
};

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
	const name = file.replace(/\.json$/, "");
	it.concurrent(name, { timeout: 300_000 }, async () => {
		const c = CaseSchema.parse(
			JSON.parse(readFileSync(`${dir}/${file}`, "utf8")),
		);
		const score = await gradeSession(c.session, {
			id: name,
			briefing: c.briefing,
			model: MODEL,
		});
		report.push(`  ${name}: ${score.call}, ${score.confidence} confidence`);
		check(
			`${name}, call ${c.expect.call}`,
			score.call === c.expect.call,
			score.call,
		);
		for (const [id, [low, high]] of Object.entries(c.expect.levels)) {
			const level = score.dimensions.find((d) => d.id === id)?.level ?? 0;
			check(
				`${name}, ${id} ${low} to ${high}`,
				level >= low && level <= high,
				level,
			);
		}
		for (const [n, allowed] of Object.entries(c.expect.answers)) {
			const status = score.answers[Number(n) - 1]?.status ?? "none";
			check(
				`${name}, answer ${n} ${allowed.join(" or ")}`,
				allowed.includes(status),
				status,
			);
		}
		dropped += score.droppedQuotes;
	});
}

afterAll(() => {
	process.stdout.write(
		`\nGrader: ${MODEL}\n${report.join("\n")}\nAgreement: ${agreed} of ${checks}. Quotes nobody said: ${dropped}.\n`,
	);
	expect(agreed / checks).toBeGreaterThanOrEqual(AGREEMENT);
});
