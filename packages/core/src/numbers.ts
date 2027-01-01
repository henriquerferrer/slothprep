// The same number can be written "14,000,000", "14M" or "fourteen million", and
// someone who types what they said will use the words.

export interface Amount {
	value: number;
	unit: "%" | "x" | null;
	/** As it stands in the text. */
	raw: string;
	index: number;
}

const ONES =
	"zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
		" ",
	);
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SCALE: Record<string, number> = {
	hundred: 100,
	thousand: 1e3,
	million: 1e6,
	billion: 1e9,
	k: 1e3,
	m: 1e6,
	b: 1e9,
	bn: 1e9,
};
const small = new Map([
	...ONES.map((w, i) => [w, i] as const),
	...TENS.map((w, i) => [w, (i + 2) * 10] as const),
]);

const UNIT = String.raw`(?:\s?(%)|\s(?:(per\s?cent|percent)|(times))\b|(x)\b)`;
const DIGITS = String.raw`[$€£]?\s?(\d{1,3}(?:[,\u00a0\u202f ]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)*)(?:(k|m|bn|b)\b|\s(thousand|million|billion)\b)?`;
const TEN = `(?:${TENS.join("|")})`;
const LARGE = "(?:thousand|million|billion)";
/** One to ninety-nine. "Twenty fifteen" is not one number. */
const SMALL = String.raw`(?:${TEN}(?:[\s-]+(?:${ONES.slice(1, 10).join("|")}))?|${ONES.join("|")})\b`;
/** "Two hundred and five", but not in "between two hundred and five hundred". */
const UP_TO_HUNDREDS = String.raw`(?:(?:${SMALL}|an?)[\s-]+hundred\b(?:[\s-]+(?:and\s+)?${SMALL}(?!\s+hundred\b))?|${SMALL}(?:\s+point(?:\s+(?:${ONES.slice(0, 10).join("|")})\b)+)?)`;
const SCALED = String.raw`(?:${UP_TO_HUNDREDS}|an?)[\s-]+${LARGE}\b`;
/** "Twenty twenty-four" and "nineteen ninety-nine", not "twenty forty-minute calls". */
const YEAR = String.raw`(?:nineteen|twenty)[\s-]+(?:${TEN}(?:[\s-]+(?:${ONES.slice(1, 10).join("|")}))?|${ONES.slice(10).join("|")})\b(?!-\p{L}|[\s-]+(?:hundred|${LARGE}|per\s?cent|percent|times|(?:second|minute|hour|day|week|month|year)s?|(?:and|or)\s+${SMALL})\b)`;
const PART = String.raw`and\s+a\s+(?:half|quarter)\b`;
/** "Three and a half million" and "a million and a half". */
const PARTED = String.raw`${SMALL}\s+${PART}(?:\s+${LARGE}\b)?|(?:an?|${SMALL})\s+${LARGE}\s+${PART}`;
const WORDS = String.raw`${YEAR}|${PARTED}|half\s+a(?=\s+(?:per\s?cent|percent|million|billion)\b)|${SCALED}(?:[\s-]+${SCALED})*(?:[\s-]+(?:and\s+)?${UP_TO_HUNDREDS}(?!\s+${LARGE}\b))?|${UP_TO_HUNDREDS}`;
const AMOUNT = new RegExp(
	String.raw`(?<![\p{L}\p{N}]|\d[.,])(?:${DIGITS}|(${WORDS}))${UNIT}?(?![\p{L}\p{N}]|[.,]\d)`,
	"giu",
);

function fromDigits(text: string): number {
	if (/^\d{1,3}([,\u00a0\u202f ]\d{3})+(\.\d+)?$/.test(text)) {
		return Number(text.replace(/[,\u00a0\u202f ]/g, ""));
	}
	return Number(text.replace(",", "."));
}

function fromWords(text: string): number {
	const words = text.toLowerCase().split(/[\s-]+/);
	if (words[0] === "half") return 0.5 * (SCALE[words[2] ?? ""] ?? 1);
	if (new RegExp(`^(?:${YEAR})$`, "iu").test(text)) {
		const rest = words.slice(1).reduce((n, w) => n + (small.get(w) ?? 0), 0);
		return (small.get(words[0] ?? "") ?? 0) * 100 + rest;
	}
	const over = /^(.+ (thousand|million|billion)) and a (half|quarter)$/.exec(
		words.join(" "),
	);
	if (over) {
		const [, whole = "", scale = "", part] = over;
		return (
			fromWords(whole) + (part === "half" ? 0.5 : 0.25) * (SCALE[scale] ?? 1)
		);
	}
	const parted = /^(.+) and a (half|quarter)(?: (\w+))?$/.exec(words.join(" "));
	if (parted) {
		const [, whole = "", part, scale = ""] = parted;
		const more = part === "half" ? 0.5 : 0.25;
		return (fromWords(whole) + more) * (SCALE[scale] ?? 1);
	}
	let total = 0;
	let part = 0;
	let decimals = "";
	let afterPoint = false;
	for (const w of words) {
		const n = small.get(w);
		if (w === "point") afterPoint = true;
		else if (n !== undefined) {
			if (afterPoint) decimals += n;
			else part += n;
		} else if (w === "a" || w === "an") part = 1;
		else if (w in SCALE) {
			const value = part + Number(`0.${decimals || 0}`);
			decimals = "";
			afterPoint = false;
			if (w === "hundred") part = (value || 1) * 100;
			else {
				total += (value || 1) * (SCALE[w] ?? 1);
				part = 0;
			}
		}
	}
	return total + part + Number(`0.${decimals || 0}`);
}

export function numbersIn(text: string): Amount[] {
	return [...text.matchAll(AMOUNT)].flatMap((m) => {
		const [raw, digits, short, long, words, sign, percent, times, x] = m;
		const scale = SCALE[(short ?? long ?? "").toLowerCase()] ?? 1;
		const value = digits ? fromDigits(digits) * scale : fromWords(words ?? "");
		if (!Number.isFinite(value)) return [];
		return [
			{
				value: Number(value.toPrecision(12)),
				unit:
					sign || percent ? ("%" as const) : times || x ? ("x" as const) : null,
				raw: raw.trim(),
				index: m.index,
			},
		];
	});
}

/** The text with every number written one way. */
export function withPlainNumbers(text: string): string {
	let out = "";
	let from = 0;
	for (const n of numbersIn(text)) {
		out += `${text.slice(from, n.index)} ${n.value}${n.unit === "%" ? "percent" : (n.unit ?? "")} `;
		from = n.index + text.slice(n.index).indexOf(n.raw) + n.raw.length;
	}
	return out + text.slice(from);
}
