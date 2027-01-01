import { z } from "zod";
import {
	boldFields,
	contentLines,
	firstTable,
	introSection,
	shownLines,
	splitCompanyRole,
	splitSections,
} from "./text";

// Read only. Reports are career-ops' evaluation output.

export const ReportSchema = z.object({
	company: z.string(),
	role: z.string(),
	date: z.string().nullable(),
	url: z.string().nullable(),
	score: z.number().nullable(),
	plan: z.array(
		z.object({
			requirement: z.string(),
			story: z.string(),
			reflection: z.string(),
		}),
	),
	sections: z.array(z.object({ title: z.string(), body: z.string() })),
});
export type Report = z.infer<typeof ReportSchema>;

export function parseReport(text: string): Report {
	const lines = contentLines(text);
	const title = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, "") ?? "";
	const { intro, rawIntro, sections } = splitSections(
		lines,
		2,
		shownLines(text),
	);
	const head = boldFields(intro);
	const plan = sections.find((s) =>
		/^(?:Block\s+)?F\b.*interview plan/i.test(s.title),
	);
	const score = /(\d+(?:\.\d+)?)\s*\/\s*5/.exec(head.Score ?? "")?.[1];
	return ReportSchema.parse({
		...splitCompanyRole(title),
		date: head.Date || null,
		url: head.URL || null,
		score: score ? Number(score) : null,
		plan: firstTable(plan?.lines ?? []).map((r) => ({
			requirement: r["jd requirement"] ?? "",
			story: r["star+r story"] ?? r.story ?? "",
			reflection: r.reflection ?? "",
		})),
		sections: [
			...introSection(intro, rawIntro),
			...sections.map((s) => ({
				title: s.title,
				body: s.raw.join("\n").trim(),
			})),
		],
	});
}
