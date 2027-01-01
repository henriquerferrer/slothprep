import { writtenNumber } from "./exact-json";

const MAX = 600;

/** JSON data as Python source, for showing test input next to Python code. */
export function pythonLiteral(value: unknown, max = MAX): string {
	return cut(write(value), 0, max);
}

/** Two values that differ, both cut so that the first difference shows. */
export function differingLiterals(
	expected: unknown,
	got: unknown,
): { expected: string; got: string } {
	const a = write(expected);
	const b = write(got);
	let at = 0;
	while (at < a.length && a[at] === b[at]) at++;
	const from = Math.max(a.length, b.length) > MAX ? Math.max(0, at - 200) : 0;
	return { expected: cut(a, from, MAX), got: cut(b, from, MAX) };
}

const cut = (text: string, from: number, max: number) =>
	`${from > 0 ? "…" : ""}${text.slice(from, from + max)}${text.length > from + max ? "…" : ""}`;

function write(v: unknown): string {
	if (v === null || v === undefined) return "None";
	if (typeof v === "boolean") return v ? "True" : "False";
	const number = writtenNumber(v);
	if (number !== null) return number;
	if (Array.isArray(v)) return `[${v.map(write).join(", ")}]`;
	if (typeof v === "object") {
		return `{${Object.entries(v)
			.map(([k, x]) => `${JSON.stringify(k)}: ${write(x)}`)
			.join(", ")}}`;
	}
	return JSON.stringify(v);
}
