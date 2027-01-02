// Fixed structured answers, by the title of the JSON schema that was asked for.
export default function answers(title, input) {
	switch (title) {
		case "Test":
			return { word: "moss" };
		case "Grade":
			return grade(JSON.parse(input));
		case "PlanDraft":
			return plan(JSON.parse(input));
		case "CodeGrade":
			return codeGrade(JSON.parse(input));
		case "Verdict":
			return verdict(JSON.parse(input));
		case "Challenge":
			return {
				challenge: `How do you know that was you, and not luck? (${JSON.parse(input).earlier.length + 1})`,
			};
		case "PanelQuestion": {
			const { slide, earlier } = JSON.parse(input);
			return {
				question: `On “${slide.title}”: what would break first? (${earlier.length + 1})`,
			};
		}
		case "StepReview": {
			const { step, steps } = JSON.parse(input);
			const { candidate, diagram } = steps.at(-1);
			const loose = diagram?.nothingConnectsTo ?? [];
			const review = {
				open: [`${step.title}: no numbers yet.`],
				question: loose.length
					? `What is ${loose[0]} for?`
					: candidate.includes("now with numbers")
						? "Where do the numbers come from?"
						: `What goes wrong first in “${step.title}”?`,
			};
			return candidate.includes("Take your time")
				? new Promise((done) => setTimeout(done, 3000, review))
				: review;
		}
		case "AiUseGrade":
			return aiUse(JSON.parse(input));
		case "TalkVerdict":
			return talkVerdict(JSON.parse(input));
		default:
			return {};
	}
}

/** Weak on evidence, with one quote that nobody said. */
function grade({ rubric, transcript }) {
	const first = transcript[0];
	const said = first.candidate.split(/\s+/).slice(0, 5).join(" ");
	return {
		dimensions: rubric.map(({ id, label }, i) => ({
			id,
			level: id === "evidence" ? 1 : 3,
			why: `You were graded on this: ${label}.`,
			quotes: [
				{ question: first.question, text: said },
				...(i === 0
					? [{ question: 1, text: "I personally saved the whole company" }]
					: []),
			],
			question: `Which result are you most sure of, and how was it measured? (${id})`,
		})),
		answers: transcript.map(({ question }) => ({
			question,
			status: question === 1 ? "thin" : "solid",
			gap: question === 1 ? "You gave no result." : null,
			quote: question === 1 ? said : null,
			next: question === 1 ? "End with what changed." : null,
		})),
		reason: "The story is clear, but nothing shows that it worked.",
		call: "no-hire",
		confidence: "medium",
	};
}

/** One question from the prep file, one made up, and a claim to throw out. */
function plan({ prep, stories, claims }) {
	const reported = /^\s+- (.+\?) —/m.exec(prep)?.[1] ?? "";
	const one = {
		competency: "ownership",
		strong: ["Names the number first", ...claims.slice(0, 1)],
		weak: ["Talks about the team only"],
		followUps: ["What would you do differently?"],
		story: stories[0]?.title ?? null,
	};
	return {
		topics: [
			{
				topic: "Delivery guarantees",
				stance: "go-deep",
				why: "The post names them.",
			},
			{
				topic: "Fleet telemetry",
				stance: "gap",
				why: "Your files say little about it.",
			},
		],
		questions: [
			{ ...one, question: reported, source: reported },
			{
				...one,
				question: "How do you decide what to measure first?",
				source: "They told me this in person",
				strong: ["Starts from a decision"],
				story: null,
			},
		],
	};
}

/** Complete when the telling is long enough. */
function verdict({ said, claims }) {
	const full = said.split(/\s+/).length >= 12;
	return {
		answered: full ? "yes" : "partly",
		kept: ["What was wrong"],
		// The last one is a claim the candidate must not make.
		missing: [
			...(full ? [] : ["What you did", "The result"]),
			...claims.slice(0, 1),
		],
		changed: [{ said: "nobody said this at all", story: "Something else" }],
		next: "Say the number before you explain it.",
	};
}

/** Clear, with one quote that nobody said. */
function talkVerdict({ talk, answers }) {
	const first = talk.find((t) => t.said);
	return {
		takeaway: "Parcels are not lost any more.",
		clear: "yes",
		points: [
			{
				slide: first.slide,
				what: "Say what it cost before you say how it worked.",
				quote: first.said.split(/\s+/).slice(0, 5).join(" "),
			},
			{
				slide: first.slide,
				what: "Slow down here.",
				quote: "I personally saved the whole company",
			},
		],
		answers: answers.map(({ question }) => ({
			question,
			status: "thin",
			gap: "You did not say what you would do about it.",
		})),
		next: "Start with the customer.",
	};
}

/** Good, with one quote that nobody wrote. */
function aiUse({ rubric, happened }) {
	const first = happened.find((h) => h.asks);
	return {
		dimensions: rubric.map(({ id, label }, i) => ({
			id,
			level: id === "checking" ? (/do it all/i.test(first.text) ? 1 : 2) : 3,
			why: `You were judged on this: ${label}.`,
			quotes: [
				{
					prompt: first.asks,
					text: first.text.split(/\s+/).slice(0, 5).join(" "),
				},
				...(i === 0
					? [{ prompt: 1, text: "please just do the whole thing" }]
					: []),
			],
		})),
		next: "Say how you will check it before you ask.",
	};
}

/** Structure is missing, with one place that does not exist. */
function codeGrade({ rubric, files }) {
	const [file] = Object.keys(files);
	return {
		dimensions: rubric.map(({ id, label }) => ({
			id,
			level: id === "structure" ? 1 : 3,
			why: `About this: ${label}.`,
			places: [
				{ file, from: 1, to: 1 },
				...(id === "structure" ? [{ file, from: 9000, to: 9001 }] : []),
			],
		})),
		next: "Write down the data you keep before the first loop.",
	};
}
