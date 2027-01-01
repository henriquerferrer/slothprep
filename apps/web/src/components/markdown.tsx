import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// react-markdown builds React elements and ignores raw HTML, so text from the
// user's files or from a model cannot inject markup.
export function Markdown({ children }: { children: string }) {
	return (
		<div className="prose max-w-prose overflow-x-auto text-foreground prose-headings:text-foreground prose-a:text-canopy prose-code:text-foreground prose-strong:text-foreground prose-th:text-foreground">
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				components={{
					a: ({ href, children }) => (
						<a href={href} target="_blank" rel="noreferrer">
							{children}
						</a>
					),
					img: () => null,
				}}
			>
				{children}
			</ReactMarkdown>
		</div>
	);
}
