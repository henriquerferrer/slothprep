import { Link } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** The page for a link to another career-ops file, if slothprep has one. */
function pageFor(href: string, folder: string) {
	const { pathname } = new URL(href, `file:///${folder}/`);
	const [, sessions, name] =
		/^\/interview-prep\/(sessions\/)?([^/]+)\.md$/.exec(pathname) ?? [];
	if (!name) return null;
	const id = decodeURIComponent(name);
	if (sessions) return { to: "/history/$id", params: { id } } as const;
	if (id === "story-bank") return { to: "/stories" } as const;
	return { to: "/notes/$id", params: { id } } as const;
}

// react-markdown builds React elements and ignores raw HTML, so text from the
// user's files or from a model cannot inject markup.
export function Markdown({
	children,
	folder = "interview-prep",
}: {
	children: string;
	/** Where the text comes from, to follow its links to other files. */
	folder?: string;
}) {
	return (
		<div className="prose max-w-prose">
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				components={{
					a: ({ href = "", children }) => {
						if (/^(https?:|mailto:)/i.test(href)) {
							return (
								<a href={href} target="_blank" rel="noreferrer">
									{children}
								</a>
							);
						}
						const page = href && !href.startsWith("#") && pageFor(href, folder);
						return page ? <Link {...page}>{children}</Link> : children;
					},
					img: () => null,
					pre: ({ children }) => (
						// biome-ignore lint/a11y/noNoninteractiveTabindex: long lines scroll, which has to work by keyboard
						<pre tabIndex={0}>{children}</pre>
					),
					table: ({ children }) => (
						<section
							aria-label="Table"
							className="overflow-x-auto"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls, which has to work by keyboard
							tabIndex={0}
						>
							<table>{children}</table>
						</section>
					),
				}}
			>
				{children}
			</ReactMarkdown>
		</div>
	);
}
