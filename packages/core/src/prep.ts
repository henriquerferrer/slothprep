import { z } from "zod";
import {
	boldFields,
	contentLines,
	introSection,
	shownLines,
	splitCompanyRole,
	splitSections,
} from "./text";

// Format: career-ops' modes/interview-prep.md. People edit these by hand, so
// anything unrecognised stays readable as a plain section.

export const PrepQuestionSchema = z.object({
	text: z.string().min(1),
	source: z.string().nullable(),
	inferred: z.boolean(),
});
export type PrepQuestion = z.infer<typeof PrepQuestionSchema>;

export const PrepSchema = z.object({
	company: z.string(),
	role: z.string(),
	url: z.string().nullable(),
	researched: z.string().nullable(),
	reportNumber: z.number().int().nullable(),
	process: z.record(z.string(), z.string()),
	/** What the process section says outside those fields. */
	processNotes: z.string(),
	rounds: z.array(
		z.object({
			number: z.number().int(),
			title: z.string(),
			audience: z.string().nullable(),
			duration: z.string().nullable(),
			evaluates: z.string().nullable(),
			prepare: z.string().nullable(),
			questions: z.array(PrepQuestionSchema),
		}),
	),
	checklist: z.array(
		z.object({
			done: z.boolean(),
			topic: z.string(),
			why: z.string().nullable(),
		}),
	),
	sections: z.array(z.object({ title: z.string(), body: z.string() })),
});
export type Prep = z.infer<typeof PrepSchema>;

function parseQuestion(line: string): PrepQuestion | null {
	const text = line.replace(/^\s*[-*]\s+/, "").trim();
	const tag =
		/^(.*?)\s*(?:[—–-]\s*)?\[(source:\s*[^\]]+|inferred[^\]]*)\]\s*$/i.exec(
			text,
		);
	const question = (tag ? tag[1] : text)?.trim() ?? "";
	if (!question) return null;
	const source = tag?.[2]?.replace(/^source:\s*/i, "").trim() ?? null;
	return { text: question, source, inferred: /^inferred/i.test(source ?? "") };
}

const orNull = (s: string | undefined) => s?.trim() || null;

export function parsePrep(text: string): Prep {
	const lines = contentLines(text);
	const titleLine =
		lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, "") ?? "";
	const { company, role } = splitCompanyRole(titleLine);
	const { intro, rawIntro, sections } = splitSections(
		lines,
		2,
		shownLines(text),
	);
	const head = boldFields(intro);

	const rounds = splitSections(lines, 3).sections.flatMap((s) => {
		const m =
			/^Round\s+(\d+):\s*(.*?)(?:\s*[—–-]\s*audience:\s*`?([\w-]+)[^`]*`?.*)?$/i.exec(
				s.title,
			);
		if (!m) return [];
		// A `##` heading ends the round even though we split on `###`.
		const stop = s.lines.findIndex((l) => /^##\s/.test(l));
		const body = stop === -1 ? s.lines : s.lines.slice(0, stop);
		const f = boldFields(body);
		const from = body.findIndex((l) => /\*\*Reported questions:\*\*/.test(l));
		const questions: PrepQuestion[] = [];
		for (const line of from === -1 ? [] : body.slice(from + 1)) {
			if (!/^\s+[-*]\s/.test(line)) break;
			const q = parseQuestion(line);
			if (q) questions.push(q);
		}
		return [
			{
				number: Number(m[1]),
				title: (m[2] ?? "").trim(),
				audience: orNull(m[3]),
				duration: orNull(f.Duration),
				evaluates: orNull(f["What they evaluate"]),
				prepare: orNull(f["How to prepare"]),
				questions,
			},
		];
	});

	const checklist = lines.flatMap((l) => {
		const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(l);
		if (!m) return [];
		const [topic = "", why] = (m[2] ?? "").split(/\s+[—–-]\s+why:\s*/i);
		return [
			{
				done: m[1] !== " ",
				topic: topic.trim(),
				why: orNull(why?.replace(/^"(.*)"$/, "$1")),
			},
		];
	});

	const overview = sections.find((s) => /^Process Overview/i.test(s.title));
	// The rounds can follow as `###` headings inside the same section.
	const upTo = (overview?.lines.findIndex((l) => /^###/.test(l)) ?? -1) >>> 0;
	const process = overview?.lines.slice(0, upTo) ?? [];
	const processNotes = (overview?.raw.slice(0, upTo) ?? [])
		.filter((_, i) => Object.keys(boldFields([process[i] ?? ""])).length === 0)
		.join("\n")
		.trim();

	const report = /\[?0*(\d+)\]?/.exec(head.Report ?? "");
	return PrepSchema.parse({
		company: company || titleLine,
		role,
		url: orNull(head.URL?.replace(/^N\/A$/i, "")),
		researched: orNull(head.Researched),
		reportNumber: report ? Number(report[1]) : null,
		process: boldFields(process),
		processNotes,
		rounds,
		checklist,
		sections: [
			...introSection(intro, rawIntro),
			...sections.map((s) => ({
				title: s.title,
				body: s.raw.join("\n").trim(),
			})),
		],
	});
}
