import { expect, it } from "vitest";
import { exercisesFor } from "./exercises";

it.each([
	["System design", ["design"]],
	[
		"Technical phone screen. 60 minutes, shared editor",
		["drill", "mock:technical"],
	],
	["Recruiter screen", ["mock:screen"]],
	["Hiring manager", ["mock:hiring-manager"]],
	["Take-home, then present it to a panel", ["talk"]],
	["Coding with an AI assistant", ["assisted"]],
	["Coding", ["drill"]],
	["Behavioural", ["mock:behavioral"]],
	[
		"Onsite: system design, coding and values",
		["design", "drill", "mock:onsite"],
	],
	["Final round", ["mock:final"]],
	["Chat with the team", ["mock:behavioral"]],
	["", ["mock:behavioral"]],
	["Live coding. Share your screen", ["drill"]],
	["Hiring manager. No coding", ["mock:hiring-manager"]],
	["Recruiter screen. Dial-in code 4821", ["mock:screen"]],
	["Hiring manager. We build AI tools for hospitals", ["mock:hiring-manager"]],
	["Build a feature with AI", ["assisted"]],
	["Culture fit. Feedback loop within a week", ["mock:behavioral"]],
	["Interview loop, four talks", ["mock:onsite"]],
	["Email exchange, maintain contact", ["mock:behavioral"]],
])("%s", (text, expected) => {
	expect(
		exercisesFor(text).map((e) =>
			e.kind === "mock" ? `mock:${e.round}` : e.kind,
		),
	).toEqual(expected);
});
