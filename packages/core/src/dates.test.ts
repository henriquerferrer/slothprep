import { describe, expect, it } from "vitest";
import { clock, daysBetween, localDate, longDate } from "./dates";

describe("dates", () => {
	it("counts whole days between local dates", () => {
		expect(daysBetween("2027-01-01", "2027-01-04T09:00")).toBe(3);
		expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
		expect(daysBetween("2027-01-02", "2027-01-01")).toBe(-1);
	});
	it("writes a date out", () => {
		expect(longDate("2099-03-04T15:00")).toBe("4 March 2099, 15:00");
		expect(longDate("2099-03-04")).toBe("4 March 2099");
		expect(longDate("soon")).toBe("soon");
	});
	it("formats seconds as a clock", () => {
		expect(clock(125)).toBe("2:05");
		expect(clock(0)).toBe("0:00");
		expect(clock(3725)).toBe("1:02:05");
	});
	it("uses the local calendar day", () => {
		expect(localDate(new Date(2027, 0, 1, 0, 5))).toBe("2027-01-01");
	});
});
