import { describe, expect, it } from "vitest";
import { place } from "./draft-stamp";

const by = (writer: string, seq: number) => ({ writer, seq });

describe("where a save belongs", () => {
	it("follows its own page and the save it started from", () => {
		const stamp = { ...by("b", 3), base: by("a", 2) };
		expect(place(stamp, null)).toBe("next");
		expect(place(stamp, by("a", 2))).toBe("next");
		expect(place(stamp, by("b", 2))).toBe("next");
		expect(place(stamp, by("b", 4))).toBe("late");
		expect(place(stamp, by("a", 3))).toBe("conflict");
		expect(place(stamp, by("c", 1))).toBe("conflict");
	});

	it("follows what the page it goes on from sent, in whatever order that arrives", () => {
		const one = { ...by("b", 1), base: by("s", 1), after: by("a", 4) };
		const two = { ...by("c", 1), base: by("s", 1), after: by("a", 4) };
		expect(place(one, by("s", 1))).toBe("next");
		expect(place(one, by("a", 3))).toBe("next");
		expect(place(one, by("a", 4))).toBe("next");
		expect(place(one, by("a", 5))).toBe("conflict");
		// Two pages that go on from the same copy: the second is refused.
		expect(place(two, by("b", 1))).toBe("conflict");
		// And the old page's late save cannot undo the new page's.
		expect(place({ ...by("a", 4), base: by("s", 1) }, by("b", 1))).toBe(
			"conflict",
		);
	});
});
