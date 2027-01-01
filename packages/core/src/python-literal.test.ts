import { expect, it } from "vitest";
import { pythonLiteral } from "./python-literal";

it("writes values the way the solution sees them", () => {
	expect(
		pythonLiteral(["get", 1, 2.5, null, true, { a: [false] }, 'q"\n🦥']),
	).toBe('["get", 1, 2.5, None, True, {"a": [False]}, "q\\"\\n🦥"]');
	expect(pythonLiteral([])).toBe("[]");
});

it("cuts very long values", () => {
	expect(pythonLiteral(["x".repeat(5000)], 100)).toHaveLength(101);
	expect(pythonLiteral(["x".repeat(5000)], 100).endsWith("…")).toBe(true);
});
