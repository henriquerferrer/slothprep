// Fixed structured answers, by the title of the JSON schema that was asked for.
export default function answers(title, input) {
	switch (title) {
		case "Test":
			return { word: "moss" };
		case "Grade":
			return grade(JSON.parse(input));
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
