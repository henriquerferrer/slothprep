/** What was weakest last time, to be shown until it has an answer. */
export function AskThisTime({ question }: { question: string }) {
	return (
		<div className="max-w-prose border-canopy border-l-4 bg-lichen px-5 py-4">
			<p>Have an answer to this in your design:</p>
			<p className="font-bold text-lg">{question}</p>
		</div>
	);
}
