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

/** "2027-03-04 at 3:00 PM" as 2027-03-04T15:00, or only the day, or null. */
function momentOf(when: string): string | null {
	const day = /\d{4}-\d{2}-\d{2}/.exec(when);
	if (!day || Number.isNaN(Date.parse(day[0]))) return null;
	const time =
		/^(?:T|[\s,]+(?:at\s+)?)(\d{1,2})(?::(\d{2}))?(?::\d{2})?(?:\s*([ap])\.?m\b)?(.*)/is.exec(
			when.slice(day.index + day[0].length),
		);
	if (!time || (!time[2] && !time[3])) return day[0];
	const [, hours, minutes = "00", half, rest = ""] = time;
	// "3:00-4:00 PM" does not say whether the first time is in the morning.
	if (!half && /^\s*(?:[-–—]|to\b).*\d\s*[ap]\.?m\b/i.test(rest)) return day[0];
	if (half && !/^(?:0?[1-9]|1[0-2])$/.test(hours ?? "")) return day[0];
	const hour = half
		? (Number(hours) % 12) + (half.toLowerCase() === "p" ? 12 : 0)
		: Number(hours);
	const at = `${day[0]}T${String(hour).padStart(2, "0")}:${minutes}`;
	return Number.isNaN(Date.parse(at)) ? day[0] : at;
}

export function parseActiveInterviews(text: string): Interview[] {
	return firstTable(contentLines(text)).flatMap((r) => {
		const when = r["date/time"] ?? r.date ?? "";
		const row = InterviewSchema.safeParse({
			company: r.company ?? "",
			role: r.role ?? "",
			round: r.round ?? "",
			at: momentOf(when),
			when,
			status: r.status ?? "",
			open: !CLOSED.test(r.status ?? ""),
			notes: r.notes ?? "",
		});
		return row.success ? [row.data] : [];
	});
}
