import { slugify } from "./text";

// The steps of a system design interview and problems to practise it on. Apart
// from design.ts because the browser needs them and must not get node:fs.

export const STEPS = [
	{
		id: "requirements",
		title: "Requirements",
		minutes: 5,
		ask: "What does it have to do, what not, and how large is it?",
		covers:
			"The three or four things a user can do. What you leave out. The numbers that shape the design: users, requests, size, delay, and what may never be lost.",
		diagram: false,
	},
	{
		id: "entities",
		title: "Entities",
		minutes: 3,
		ask: "Which things does it store, and how do they belong together?",
		covers: "Each thing with its key and the fields that matter here.",
		diagram: false,
	},
	{
		id: "api",
		title: "API",
		minutes: 5,
		ask: "How does the outside talk to it?",
		covers:
			"One call for each thing a user can do: what goes in, what comes back, what happens when it is sent twice.",
		diagram: false,
	},
	{
		id: "high-level",
		title: "High-level design",
		minutes: 12,
		ask: "Which parts is it made of, and how does one request go through them?",
		covers:
			"Draw the parts and connections. Then follow one request from start to end and say why each part is there.",
		diagram: true,
	},
	{
		id: "deep-dives",
		title: "Deep dives",
		minutes: 20,
		ask: "What is hard here, and what do you do about it?",
		covers:
			"Two or three hard parts, each with an alternative and its cost. Then what fails first, how you notice, and how you bring it out.",
		diagram: false,
	},
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export const DESIGN_MINUTES = STEPS.reduce((n, s) => n + s.minutes, 0);

export interface Problem {
	title: string;
	text: string;
}

export const PROBLEMS: readonly (Problem & { id: string })[] = [
	{
		title: "Webhook delivery",
		text: "Design a service that tells customers' servers about events. Customers register an address; every event has to arrive there, even when their server is down for an hour.",
	},
	{
		title: "Scoring payments while they happen",
		text: "Design a service that gives every card payment a fraud score before it goes through. The caller waits at most 100 milliseconds for an answer.",
	},
	{
		title: "An API in front of a slow model",
		text: "Design the public API for a language model that takes between two seconds and two minutes to answer and can only work on a few requests at a time per machine.",
	},
	{
		title: "Downloads that can be resumed",
		text: "Design a program and the service behind it that download files of up to 500 gigabytes, in parallel parts, and go on where they stopped.",
	},
	{
		title: "A shared playground for prompts",
		text: "Design a web app in which a team edits prompts together, runs them against several models, and can go back to every earlier version with its results.",
	},
	{
		title: "Search over company documents",
		text: "Design a search over ten million documents of a company. People may only find what they are allowed to open, and a changed document shows up within a minute.",
	},
	{
		title: "Notifications on every channel",
		text: "Design the service through which all teams of a company send push messages, emails and texts. Nobody gets the same message twice, or one at night.",
	},
	{
		title: "A rate limiter for many regions",
		text: "Design a rate limiter for an API that runs in five regions. Each customer has one limit for all of them together.",
	},
	{
		title: "Seats for a concert",
		text: "Design the sale of 50,000 numbered seats that opens at one moment to two million people. No seat is sold twice, and a seat in a basket is free again after eight minutes.",
	},
	{
		title: "Metrics from many machines",
		text: "Design a system that collects metrics from 100,000 machines every ten seconds, shows them on dashboards, and wakes someone up when one goes wrong.",
	},
].map((p) => ({ ...p, id: slugify(p.title) }));
