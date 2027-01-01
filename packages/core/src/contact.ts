// Takes out how to reach someone, before a text goes to a program of another
// company. It works on what people write in a CV, so it is a filter and no
// promise; the page shows the text before it is copied.

import { countWords } from "./measure";

const PATTERNS = [
	/(?:mailto:)?[\w.+-]+\s*(?:@|[[(]\s*at\s*[\])])\s*[\w-]+(?:\s*(?:\.|[[(]\s*dot\s*[\])])\s*[\w-]+)*/gi,
	/(?:https?:\/\/|www\.)\S+/gi,
	// An address without https: with a path, or with a common ending.
	/(?<![\w@])(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi,
	/(?<![\w@])(?:[a-z0-9-]+\.)+(?:com|org|dev|me|app|co|pt|de|uk|eu|es|fr)\b/gi,
	/\+\d[\d\s().-]{6,}\d/g,
];

const CANDIDATE =
	/(?<![\w.,:€$£#-]|[€$£]\s)\(?\d[\d\s()./–-]{5,}\d(?![\w-]|[.,]\d)/g;
const LABELLED =
	/\b((?:tele)?phone|tel|telefone|telemóvel|telefon|mobile|móvel|handy|cell|call|fax|whatsapp)\b\W*(?:me\W+|on\W+|at\W+)?(\(?\d[\d\s()./–-]{5,}\d)(?![\w-])/gi;
const OTHER_NUMBER = /(?:isbn|issn|orcid|patent|doi|arxiv)\W*$/i;
const DATES =
	/(?<!\d)(?:\d{1,2}[./-]){0,2}(?:19|20)\d\d(?:[./-]\d{1,2}){0,2}(?!\d)/g;
const GROUPED = String.raw`\d{1,3}(?:[ .]\d{3})+`;
const RANGE = new RegExp(`^${GROUPED}\\s?[–-]\\s?${GROUPED}$`);
const QUANTITY = new RegExp(`^${GROUPED}$`);

const onlyDates = (found: string) => !/\d/.test(found.replace(DATES, ""));

/** Whether a run of digits is a phone number, of any country, or an amount. */
function isPhone(found: string, before: string, after: string): boolean {
	const digits = found.replace(/\D/g, "").length;
	if (digits < 8 || digits > 15 || OTHER_NUMBER.test(before)) return false;
	if (onlyDates(found)) return false;
	// "06/12/34/56/78" is dialled, "500/1000/2000" is measured.
	if (/\/.*\//.test(found) && !/^\(?0/.test(found)) return false;
	if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(found)) return false;
	if (RANGE.test(found)) return false;
	// "912 345 678" stands alone, "125 400 000 requests" counts something.
	const counts = /^\s+(?!(?:or|and)\b)\p{Ll}/u.test(after);
	if (counts && /^[1-9]\d*$/.test(found)) return false;
	if (QUANTITY.test(found)) {
		return digits >= 9 && !/ ?000$/.test(found) && !counts;
	}
	return digits >= 9 || /^\d\d(?:[ ./–-]\d\d){3}$/.test(found);
}

const LABEL_LINE =
	/^[\s>*_+-]*(?:(?:home|postal|private) address|address|morada|adresse|anschrift|date of birth|born)\s*[*_]*\s*:/i;

export function withoutContact(line: string): string {
	if (LABEL_LINE.test(line)) return "";
	const plain = line.replace(/\u00a0/g, " ");
	return PATTERNS.reduce((l, p) => l.replace(p, ""), plain)
		.replace(LABELLED, (all, label: string, number: string) =>
			number.replace(/\D/g, "").length >= 7 &&
			!onlyDates(number) &&
			!/ ?000$/.test(number)
				? label
				: all,
		)
		.replace(CANDIDATE, (found: string, at: number, all: string) =>
			isPhone(found, all.slice(0, at), all.slice(at + found.length))
				? ""
				: found,
		);
}

interface Heading {
	line: number;
	/** 1 to 6, and 7 for a line in bold or in capitals. */
	rank: number;
	title: string;
}

function headings(lines: readonly string[]): Heading[] {
	return lines.flatMap((text, line) => {
		const hashes = /^(#{1,6})\s+(.+?)[\s#]*$/.exec(text);
		if (hashes) {
			return [{ line, rank: hashes[1]?.length ?? 1, title: hashes[2] ?? "" }];
		}
		const under = /^(=|-)\1{2,}\s*$/.exec(lines[line + 1] ?? "");
		if (under && /^\s{0,3}[^\s>*+-]/.test(text)) {
			return [{ line, rank: under[1] === "=" ? 1 : 2, title: text }];
		}
		const bold = /^\s*(?:\*\*|__)([^*_]+?):?(?:\*\*|__):?\s*$/.exec(text);
		const capitals = /^[\p{Lu}&\s]{4,40}$/u.test(text.trim())
			? text.trim()
			: "";
		const title = bold?.[1] ?? capitals;
		return title ? [{ line, rank: 7, title }] : [];
	});
}

const CONTACT_TITLE =
	/^(?:(?:contacts?|contactos?|kontakt|personal)(?:\s+(?:me|us|details?|info|information|data))?|(?:home |postal )?address|morada|adresse|get in touch|(?:how to )?reach me|how to reach me|links|phone|e-?mail)(?:\s*(?:[&+/,]|and\b)\s*(?:contacts?|address|phone|e-?mail|links|details|info|location|social|web)\b.*)?$/i;
const WORK_TITLE =
	/^(?:(?:work|professional|relevant|selected)\s+)?(?:experience|work|employment|career|history|education|skills|projects|summary|profile|about|publications|talks|awards|certifications|languages|volunteering)\b/i;
const plainTitle = (title: string) =>
	title
		.replace(/[*_]/g, "")
		.replace(/^[^\p{L}]+/u, "")
		.replace(/\W+$/, "");

/** A CV without its contact details: in its header, a section or a line. */
export function withoutContactDetails(cv: string): string {
	const lines = cv.split("\n");
	const all = headings(lines);
	const isContact = (h: Heading) => CONTACT_TITLE.test(plainTitle(h.title));

	// Above the first part of a CV stands how to reach its owner.
	const isWork = (h: Heading) => WORK_TITLE.test(plainTitle(h.title));
	const first =
		all.find((h) => h.rank === 2) ??
		all.find(isWork) ??
		all.filter((h) => h.rank < 7)[1];
	const list = lines.findIndex((l) => /^\s*[-*+]\s/.test(l));
	const headerEnd =
		first?.line ?? (list < 0 ? Math.min(6, lines.length) : list);

	const byLine = new Map(all.map((h) => [h.line, h]));
	let skipped = 0;
	return lines
		.filter((line, i) => {
			const h = byLine.get(i);
			// "Work" below "Contact" is an address, "Experience" is not.
			const inside = h && /^work\b(?! exp| hist)/i.test(plainTitle(h.title));
			if (h && (h.rank <= skipped || (isWork(h) && !inside))) skipped = 0;
			if (h && !skipped && isContact(h)) skipped = h.rank;
			if (skipped) return false;
			// "Engineer with 10 years in payments." says nothing about where.
			const prose = /^[^|·•]*\p{Ll}{2}\.$/u.test(line.trim());
			const reach =
				withoutContact(line) !== line ||
				(/\d|[|·•]/.test(line) && !(prose && countWords(line) >= 6));
			return i >= headerEnd || !reach;
		})
		.map(withoutContact)
		.join("\n");
}
