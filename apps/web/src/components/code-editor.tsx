import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
} from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import {
	bracketMatching,
	HighlightStyle,
	indentOnInput,
	indentUnit,
	syntaxHighlighting,
} from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, Text } from "@codemirror/state";
import {
	drawSelection,
	EditorView,
	highlightActiveLine,
	keymap,
	lineNumbers,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { type RefObject, useEffect, useRef, useState } from "react";

// A plain editor on purpose: no completion and no suggestions, as in the room
// the user is practising for.

const colors = HighlightStyle.define([
	{
		tag: [t.keyword, t.operatorKeyword],
		color: "var(--canopy)",
		fontWeight: "600",
	},
	{ tag: [t.string, t.special(t.string)], color: "var(--amber)" },
	{ tag: [t.number, t.bool, t.null], color: "var(--clay)" },
	{ tag: t.comment, color: "var(--muted-foreground)", fontStyle: "italic" },
	{
		tag: [t.function(t.definition(t.variableName)), t.className],
		fontWeight: "700",
	},
]);

const theme = EditorView.theme({
	"&": {
		height: "100%",
		backgroundColor: "var(--surface)",
		fontSize: "0.95rem",
	},
	"&.cm-focused": { outline: "3px solid var(--canopy)", outlineOffset: "-3px" },
	".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
	".cm-content": { caretColor: "var(--foreground)", paddingBlock: "0.75rem" },
	".cm-cursor": {
		borderLeftColor: "var(--foreground)",
		borderLeftWidth: "2px",
	},
	".cm-gutters": {
		backgroundColor: "transparent",
		color: "var(--muted-foreground)",
		border: "none",
	},
	".cm-activeLine": {
		backgroundColor: "color-mix(in oklab, var(--lichen) 35%, transparent)",
	},
	"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
		{ backgroundColor: "var(--lichen)" },
	".cm-panels": {
		backgroundColor: "var(--sunken)",
		color: "var(--foreground)",
	},
});

/** Changes the open document from outside, as one step that can be undone. */
export interface EditorHandle {
	replace: (text: string) => void;
}

/** The part in which two texts differ. */
function difference(before: string, after: string) {
	let from = 0;
	const most = Math.min(before.length, after.length);
	while (from < most && before[from] === after[from]) from++;
	let same = 0;
	while (
		same < most - from &&
		before[before.length - 1 - same] === after[after.length - 1 - same]
	)
		same++;
	return {
		from,
		to: before.length - same,
		insert: after.slice(from, after.length - same),
	};
}

export function CodeEditor({
	name,
	value,
	readOnly = false,
	onChange,
	onRun,
	handle,
}: {
	/** The file name. Changing it opens another document. */
	name: string;
	value: string;
	readOnly?: boolean;
	onChange?: (text: string) => void;
	onRun?: () => void;
	handle?: RefObject<EditorHandle | null>;
}) {
	const host = useRef<HTMLDivElement>(null);
	const latest = useRef({ value, onChange, onRun });
	latest.current = { value, onChange, onRun };
	const view = useRef<EditorView>(null);
	// Each file keeps its own undo history and cursor.
	const states = useRef(new Map<string, EditorState>());
	const [lock] = useState(() => new Compartment());

	useEffect(() => {
		if (!host.current) return;
		const kept = states.current.get(name);
		const opened = new EditorView({
			parent: host.current,
			state: kept?.doc.eq(Text.of(latest.current.value.split(/\r?\n/)))
				? kept
				: EditorState.create({
						doc: latest.current.value,
						extensions: [
							keymap.of([
								{
									key: "Mod-Enter",
									run: () => {
										latest.current.onRun?.();
										return true;
									},
								},
								...defaultKeymap,
								...historyKeymap,
								...searchKeymap,
								indentWithTab,
							]),
							lineNumbers(),
							history(),
							drawSelection(),
							indentOnInput(),
							bracketMatching(),
							highlightActiveLine(),
							search({ top: true }),
							indentUnit.of("    "),
							EditorState.tabSize.of(4),
							lock.of([]),
							python(),
							syntaxHighlighting(colors),
							theme,
							EditorView.contentAttributes.of({
								"aria-label": name,
								tabindex: "0",
								spellcheck: "false",
								autocorrect: "off",
								autocapitalize: "off",
							}),
							EditorView.updateListener.of((u) => {
								if (u.docChanged)
									latest.current.onChange?.(u.state.doc.toString());
							}),
						],
					}),
		});
		view.current = opened;
		return () => {
			states.current.set(name, opened.state);
			opened.destroy();
		};
	}, [name, lock]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new file needs it too
	useEffect(() => {
		view.current?.dispatch({
			effects: lock.reconfigure(EditorState.readOnly.of(readOnly)),
		});
	}, [readOnly, name, lock]);

	useEffect(() => {
		if (!handle) return;
		handle.current = {
			replace(text) {
				const open = view.current;
				if (!open) return;
				// The editor has no other line ends, and counts without them.
				const next = text.replace(/\r\n?/g, "\n");
				const changes = difference(open.state.doc.toString(), next);
				open.dispatch({
					changes,
					selection: { anchor: changes.from + changes.insert.length },
					effects: EditorView.scrollIntoView(changes.from, { y: "center" }),
				});
			},
		};
		return () => {
			handle.current = null;
		};
	}, [handle]);

	return <div ref={host} className="h-full min-h-0 overflow-hidden" />;
}
