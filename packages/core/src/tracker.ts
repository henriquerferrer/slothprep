import { z } from "zod";
import { contentLines, firstTable } from "./text";

// Read only. The tracker changes through career-ops' own scripts.

export const TrackerRowSchema = z.object({
	number: z.number().int(),
	date: z.string(),
	company: z.string().min(1),
	role: z.string(),
	status: z.string(),
	reportPath: z.string().nullable(),
	notes: z.string(),
});
export type TrackerRow = z.infer<typeof TrackerRowSchema>;

export function parseTracker(text: string): TrackerRow[] {
	return firstTable(contentLines(text)).flatMap((r) => {
		const report = /\((?:[^)]*\/)?(reports\/[^)\s]+\.md)\)/.exec(
			`(${/\(([^)]+)\)/.exec(r.report ?? "")?.[1] ?? ""})`,
		);
		const row = TrackerRowSchema.safeParse({
			number: Number.parseInt(r["#"] ?? "", 10),
			date: r.date ?? "",
			company: r.company ?? "",
			role: r.role ?? "",
			status: r.status ?? "",
			reportPath: report?.[1] ?? null,
			notes: r.notes ?? "",
		});
		return row.success ? [row.data] : [];
	});
}

export const InterviewSchema = z.object({
	company: z.string().min(1),
	role: z.string(),
	round: z.string(),
	/** Local date, with time when the cell has one. */
	at: z.string().nullable(),
	when: z.string(),
	status: z.string(),
	/** False once the round is over or called off. */
	open: z.boolean(),
	notes: z.string(),
});
export type Interview = z.infer<typeof InterviewSchema>;

const CLOSED =
	/^\W*(?:done|completed?|cancell?ed|reject(?:ed)?|declined|withdrawn|discarded|closed|ghosted|passed|failed|no[- ]show)\b/i;

export function parseActiveInterviews(text: string): Interview[] {
	return firstTable(contentLines(text)).flatMap((r) => {
		const when = r["date/time"] ?? r.date ?? "";
		const m = /(\d{4}-\d{2}-\d{2})(?:[ T]+(\d{1,2}:\d{2}))?/.exec(when);
		const at = m
			? m[2]
				? `${m[1]}T${m[2].padStart(5, "0")}`
				: (m[1] ?? null)
			: null;
		const row = InterviewSchema.safeParse({
			company: r.company ?? "",
			role: r.role ?? "",
			round: r.round ?? "",
			at: at && !Number.isNaN(Date.parse(at)) ? at : null,
			when,
			status: r.status ?? "",
			open: !CLOSED.test(r.status ?? ""),
			notes: r.notes ?? "",
		});
		return row.success ? [row.data] : [];
	});
}
