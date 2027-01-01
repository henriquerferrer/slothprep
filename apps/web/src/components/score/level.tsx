import { LEVEL_LABEL } from "@slothprep/core/rubric";
import { cn } from "#/lib/utils";

/** One of four levels, as steps and as a word. Below solid is a gap. */
export function Level({
	level,
	wordless = false,
}: {
	level: number;
	/** Leaves the word to screen readers, where space is short. */
	wordless?: boolean;
}) {
	const word = LEVEL_LABEL[level - 1];
	return (
		<span className="inline-flex items-end gap-2">
			<span aria-hidden className="inline-flex h-5 items-end gap-0.5">
				{LEVEL_LABEL.map((l, i) => (
					<span
						key={l}
						className={cn(
							"w-1.5 rounded-sm",
							i >= level
								? "bg-control/35"
								: level < 3
									? "bg-clay"
									: "bg-canopy",
						)}
						style={{ height: `${25 * (i + 1)}%` }}
					/>
				))}
			</span>
			<span className={wordless ? "sr-only" : "font-semibold leading-5"}>
				{word}
			</span>
		</span>
	);
}
