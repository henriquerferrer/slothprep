// Dates in career-ops files are local calendar dates written as text, so they
// are handled as text and never shifted by a time zone.

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];
const pad = (n: number) => String(n).padStart(2, "0");

const dayNumber = (d: string) =>
	Date.parse(`${d.slice(0, 10)}T00:00:00Z`) / 86_400_000;

export function daysBetween(from: string, to: string): number {
	return dayNumber(to) - dayNumber(from);
}

export function addDays(date: string, days: number): string {
	return new Date((dayNumber(date) + days) * 86_400_000)
		.toISOString()
		.slice(0, 10);
}

export function longDate(at: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(at);
	const month = MONTHS[Number(m?.[2]) - 1];
	if (!m || !month) return at;
	return `${Number(m[3])} ${month} ${m[1]}${m[4] ? `, ${m[4]}` : ""}`;
}

export function localDate(now: Date): string {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The local calendar day of a moment, such as when an attempt started. */
export const localDay = (moment: string) => localDate(new Date(moment));

export function clock(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
