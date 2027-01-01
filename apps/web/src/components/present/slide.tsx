import type { Slide } from "@slothprep/core/deck";
import { Markdown } from "#/components/markdown";
import { cn } from "#/lib/utils";

/** One slide, as the audience sees it. */
export function SlideView({
	slide,
	level: Heading = "h3",
	large = false,
}: {
	slide: Slide;
	level?: "h1" | "h2" | "h3";
	large?: boolean;
}) {
	return (
		<div
			className={cn(
				"border bg-surface px-6 py-6 md:px-10 md:py-9",
				large && "min-h-72 md:min-h-96",
			)}
		>
			<Heading
				tabIndex={-1}
				className={cn(
					"font-bold leading-tight outline-none",
					large ? "text-3xl md:text-4xl" : "text-xl",
				)}
			>
				{slide.title}
			</Heading>
			{slide.body && (
				<div className={cn("pt-4", large && "md:[&_.prose]:text-xl")}>
					<Markdown folder="interview-prep/presentations">
						{slide.body}
					</Markdown>
				</div>
			)}
		</div>
	);
}
