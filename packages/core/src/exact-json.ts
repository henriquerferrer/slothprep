// JSON between Python and here, without losing what JavaScript cannot hold:
// 1.0 is not 1 in Python, and whole numbers there have no largest value. A
// number that would change is kept as it was written, in {"$number": "1.0"}.

interface Written {
	$number: string;
}

export function parseExact(text: string): unknown {
	const reviver = (_key: string, value: unknown, context?: unknown) => {
		if (typeof value !== "number" || !Number.isInteger(value)) return value;
		const source = (context as { source?: string } | undefined)?.source;
		return source === undefined || source === String(value)
			? value
			: { $number: source };
	};
	return JSON.parse(text, reviver as Parameters<typeof JSON.parse>[1]);
}

export const writtenNumber = (v: unknown): string | null =>
	typeof v === "number"
		? String(v)
		: typeof v === "object" && v !== null && "$number" in v
			? String((v as Written).$number)
			: null;

const isWhole = (text: string) => /^-?\d+$/.test(text);

/** Equal as in Python's `==`, but with True never 1. `exact` tells 1 from 1.0. */
export function sameValue(a: unknown, b: unknown, exact: boolean): boolean {
	const x = writtenNumber(a);
	const y = writtenNumber(b);
	if (x !== null || y !== null) {
		if (x === null || y === null) return false;
		if (x === y) return true;
		if (exact && isWhole(x) !== isWhole(y)) return false;
		if (isWhole(x) && isWhole(y)) return false;
		return Number(x) === Number(y);
	}
	if (Array.isArray(a) || Array.isArray(b)) {
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((v, i) => sameValue(v, b[i], exact))
		);
	}
	if (typeof a === "object" && a && typeof b === "object" && b) {
		const left = Object.entries(a);
		const right = new Map(Object.entries(b));
		return (
			left.length === right.size &&
			left.every(([k, v]) => right.has(k) && sameValue(v, right.get(k), exact))
		);
	}
	return a === b;
}
