import { withoutPictureData } from "@slothprep/core/deck";
import { type ReactNode, useState } from "react";
import { Button, ErrorNote, Field, inputClass } from "#/components/ui";
import { problemText } from "#/lib/page";

/** Slides as text, typed, pasted or from a file. */
export function DeckForm({
	initial = "",
	action,
	saving,
	problem,
	onSave,
	children,
}: {
	initial?: string;
	action: string;
	saving: boolean;
	problem: Error | null;
	onSave: (text: string) => void;
	children?: ReactNode;
}) {
	const [text, setText] = useState(initial);
	const [unread, setUnread] = useState(false);
	const [smaller, setSmaller] = useState(false);
	return (
		<form
			className="grid max-w-2xl gap-5"
			onSubmit={(e) => {
				e.preventDefault();
				if (text.trim()) onSave(text);
			}}
		>
			<Field label="From a file" hint="Markdown, as Marp or Slidev use it.">
				<input
					type="file"
					accept=".md,.markdown,.txt,text/markdown,text/plain"
					className={`${inputClass} file:mr-4 file:cursor-pointer file:border-0 file:bg-transparent file:font-semibold`}
					onChange={async (e) => {
						const file = e.target.files?.[0];
						if (!file) return;
						try {
							const bytes = await file.arrayBuffer();
							const all = new TextDecoder("utf-8", { fatal: true }).decode(
								bytes,
							);
							const read = withoutPictureData(all);
							setText(read);
							setSmaller(read !== all);
							setUnread(false);
						} catch {
							setUnread(true);
						}
					}}
				/>
			</Field>
			{smaller && (
				<p role="status">
					Pictures inside the file were left out. slothprep does not show them,
					and your own file stays as it is.
				</p>
			)}
			{unread && (
				<ErrorNote>
					This file is not text. Save it as Markdown first, or paste the text of
					your slides below.
				</ErrorNote>
			)}
			<Field
				label="Slides"
				hint="A line with three dashes starts the next slide. What follows “Note:” is only for you."
			>
				<textarea
					rows={12}
					value={text}
					onChange={(e) => setText(e.target.value)}
					placeholder={
						"# Moving parcels\n\n---\n\n## The problem\n\n- Updates were lost\n\nNote: tell the story of the Tuesday"
					}
					className={`${inputClass} font-mono text-sm leading-relaxed`}
				/>
			</Field>
			{problem && <ErrorNote>{problemText(problem)}</ErrorNote>}
			<div className="flex flex-wrap gap-3">
				<Button type="submit" disabled={saving || !text.trim()}>
					{saving ? "Saving" : action}
				</Button>
				{children}
			</div>
		</form>
	);
}
