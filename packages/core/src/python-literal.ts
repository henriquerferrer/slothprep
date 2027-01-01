/** JSON data as Python source, for showing test input next to Python code. */
export function pythonLiteral(value: unknown, max = 600): string {
	const text = write(value);
	return text.length > max ? `${text.slice(0, max)}…` : text;
}

function write(v: unknown): string {
	if (v === null || v === undefined) return "None";
	if (typeof v === "boolean") return v ? "True" : "False";
	if (Array.isArray(v)) return `[${v.map(write).join(", ")}]`;
	if (typeof v === "object") {
		return `{${Object.entries(v)
			.map(([k, x]) => `${JSON.stringify(k)}: ${write(x)}`)
			.join(", ")}}`;
	}
	return JSON.stringify(v);
}
