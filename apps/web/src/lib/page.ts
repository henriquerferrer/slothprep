/** What the browser tab says, and what a screen reader says on arrival. */
export const pageTitle = (title: string | undefined) => ({
	meta: [{ title: title ? `${title} - slothprep` : "slothprep" }],
});

/** A name that now follows a comma: "Final round", but not "HR screen". */
export const midSentence = (name: string) =>
	/^\p{Lu}\p{Ll}/u.test(name)
		? name.charAt(0).toLowerCase() + name.slice(1)
		: name;

/** Text from a file, made to end like a sentence. */
export const sentence = (text: string) =>
	/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;

// What browsers say when the server does not answer.
const NO_ANSWER =
	/failed to fetch|load failed|networkerror|err_connection|network connection/i;

/** A failure in words that say what to do next. */
export function problemText(error: unknown): string {
	const message = error instanceof Error ? error.message : "";
	if (NO_ANSWER.test(message)) {
		return "slothprep is not running. Start it again, then try again.";
	}
	return (
		message ||
		"Something went wrong. Reload the page. If it happens again, restart slothprep."
	);
}
