// Fixed structured answers, by the title of the JSON schema that was asked for.
export default function answers(title) {
	switch (title) {
		case "Test":
			return { word: "moss" };
		default:
			return {};
	}
}
