// Reads a Mermaid flowchart into components and connections, so code can say
// what is on it. Drawing it is Mermaid's work; this one never runs anything.

export interface DiagramNode {
	id: string;
	label: string;
}
export interface DiagramEdge {
	from: string;
	to: string;
	label: string;
}
export interface Diagram {
	kind: "flowchart" | "no-header" | "other" | "empty";
	nodes: DiagramNode[];
	edges: DiagramEdge[];
	/** Labels of components nothing connects to. */
	loose: string[];
	/** Numbers of the lines that could not be read, from 1. */
	unread: number[];
}

const HEADER =
	/^(?:flowchart|graph)(?:-elk)?(?:\s+(?:TB|TD|BT|RL|LR))?(?=\s|;|$)/i;
const OTHER =
	/^(?:sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|journey|mindmap|timeline|gitGraph|quadrantChart|requirementDiagram|sankey|xychart|packet|kanban|architecture|block|radar|treemap|C4\w+|zenuml|info)(?:-\w+)*(?=\s|:|$)/;
// "click-stream" and "click[Clicks]" are components, "click A" is a setting.
const PASSED_OVER =
	/^(?:(?:classDef|class|style|linkStyle|click)\s+[^\s\-=~]|direction\s+(?:TB|TD|BT|RL|LR)$|acc(?:Title|Descr)\s*[:{]|%%)/;
// A dash belongs to a name only before a letter: "A-->B" is an arrow.
const NAME = /^(?:[\p{L}\p{N}_/+&.#?,*!$']|:(?!::)|-(?=[\p{L}\p{N}_]))+/u;
const CLASS = /^:::(?:[\p{L}\p{N}_]|-(?=[\p{L}\p{N}_]))+/u;
const EDGE_NAME = /^[\p{L}\p{N}_]+@(?=[-=<~xo])/u;
const LINK =
	/^(?:[<xo]?--+[-xo>]|[<xo]?==+[=xo>]|[<xo]?-\.+-[xo>]?)|^(?<hidden>~~~+)/;
const LINK_WITH_TEXT =
	/^(?:[<xo]?(?:--|==|-\.)\s*"(?<q>[^"]*)"\s*(?:--+|==+|\.+-)[-=xo>]?|[<xo]?--\s*(?<a>[^-\s].*?)\s*--+[-xo>]|[<xo]?==\s*(?<b>[^=\s].*?)\s*==+[=xo>]|[<xo]?-\.\s*(?<c>[^.\s].*?)\s*\.+-[xo>]?)/;
const LINK_LABEL = /^\s*\|(?:\s*"([^"]*)"\s*|([^|]*))\|/;
const SHAPES: readonly (readonly [string, readonly string[]])[] = [
	["(((", [")))"]],
	["([", ["])"]],
	["((", ["))"]],
	["[[", ["]]"]],
	["[(", [")]"]],
	["{{", ["}}"]],
	["[/", ["/]", "\\]"]],
	["[\\", ["\\]", "/]"]],
	["[", ["]"]],
	["(", [")"]],
	["{", ["}"]],
	[">", ["]"]],
];

const plain = (label: string) =>
	label
		.trim()
		.replace(/^"([\s\S]*)"$/, "$1")
		.replace(/^`([\s\S]*)`$/, (_, text: string) =>
			text.replace(/\*{1,2}|__/g, ""),
		)
		.replace(/<br\s*\/?>|\\n/gi, " ")
		.replace(/<\/?[a-z][^>]*>/gi, "")
		.replace(/#quot;/g, '"')
		.replace(/\s+/g, " ")
		.trim();

/**
 * Without the fence of a code block, which often comes along when pasted. Its
 * line stays, empty, so that line numbers are still right.
 */
export const plainDiagram = (text: string) =>
	text
		.replace(/\r\n?/g, "\n")
		.replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n([\s\S]*?)(?:\n\2\s*|\s*)$/, "$1\n$3");

/** The text and its label, or null when the bracket is never closed. */
function shape(rest: string): { length: number; label: string } | null {
	if (rest.startsWith("@{")) {
		const all = /^@\{(?:"[^"]*"|[^"}])*\}/.exec(rest)?.[0];
		if (!all) return null;
		const label = /\blabel:\s*(?:"([^"]*)"|([^,}\n]+))/.exec(all);
		return { length: all.length, label: plain(label?.[1] ?? label?.[2] ?? "") };
	}
	const found = SHAPES.find(([open]) => rest.startsWith(open));
	if (!found) return { length: 0, label: "" };
	const [open, closes] = found;
	const quoted = /^\s*"[^"]*"\s*/.exec(rest.slice(open.length))?.[0];
	const from = open.length + (quoted?.length ?? 0);
	const ends = closes
		.map((c) => ({ c, at: rest.indexOf(c, from) }))
		.filter(({ at }) => (quoted ? at === from : at !== -1))
		.sort((a, b) => a.at - b.at);
	const end = ends[0];
	return end
		? {
				length: end.at + end.c.length,
				label: plain(rest.slice(open.length, end.at)),
			}
		: null;
}

interface Statement {
	nodes: DiagramNode[];
	edges: DiagramEdge[];
	/** Names of connections, which can get settings later like a component. */
	named: string[];
}

/** One statement: a component, or a chain of them. Null if it is neither. */
function statement(text: string): Statement | null {
	let rest = text.trim();
	const nodes: DiagramNode[] = [];
	const edges: DiagramEdge[] = [];
	const named: string[] = [];
	const group = (): string[] | null => {
		const ids: string[] = [];
		for (;;) {
			const id = NAME.exec(rest)?.[0];
			if (!id) return null;
			const box = shape(rest.slice(id.length));
			if (!box) return null;
			rest = rest
				.slice(id.length + box.length)
				.replace(CLASS, "")
				.trimStart();
			nodes.push({ id, label: box.label });
			ids.push(id);
			if (!rest.startsWith("&")) return ids;
			rest = rest.slice(1).trimStart();
		}
	};
	let from = group();
	while (from && rest) {
		const name = EDGE_NAME.exec(rest)?.[0];
		if (name) named.push(name.slice(0, -1));
		rest = rest.slice(name?.length ?? 0);
		const link = LINK.exec(rest) ?? LINK_WITH_TEXT.exec(rest);
		if (!link) return null;
		rest = rest.slice(link[0].length);
		const text = LINK_LABEL.exec(rest);
		rest = rest.slice(text?.[0].length ?? 0).trimStart();
		const { q, a, b, c, hidden } = link.groups ?? {};
		const label = plain(text?.[1] ?? text?.[2] ?? q ?? a ?? b ?? c ?? "");
		const to = group();
		if (!to) return null;
		if (!hidden) {
			for (const f of from)
				for (const t of to) edges.push({ from: f, to: t, label });
		}
		from = to;
	}
	return from && { nodes, edges, named };
}

interface Piece {
	text: string;
	/** From 0. */
	line: number;
	/** What stood before it: a line break, or a semicolon and spaces. */
	after: string;
}

/** Splits at line breaks and semicolons that are not inside a label. */
function piecesOf(lines: readonly string[], first: number): Piece[] {
	const out: Piece[] = [];
	const cut = (text: string, line: number) => {
		let depth = 0;
		let quoted = false;
		const parts = [""];
		for (const c of text) {
			if (c === '"') quoted = !quoted;
			else if (!quoted && /[[({]/.test(c)) depth++;
			else if (!quoted && /[\])}]/.test(c)) depth = Math.max(0, depth - 1);
			if (c === ";" && !quoted && depth === 0) parts.push("");
			else parts[parts.length - 1] += c;
		}
		return {
			closed: !quoted && depth === 0,
			pieces: parts.map(
				(p, i): Piece => ({
					text: p.trim(),
					line,
					after: i === 0 ? "\n" : `;${/^\s*/.exec(p)?.[0]}`,
				}),
			),
		};
	};
	for (let i = Math.max(0, first); i < lines.length; i++) {
		const line = lines[i] ?? "";
		if (/^\s*(?:%%(?!\{)|`{3}|~{3}(?!~))/.test(line)) continue;
		let now = cut(line, i);
		// A label can go over several lines. One that is never closed is
		// still being written, and then only its own line is lost.
		if (!now.closed) {
			let text = line;
			for (let j = i + 1; j < lines.length; j++) {
				text += `\n${lines[j]}`;
				const more = cut(text, i);
				if (more.closed) {
					now = more;
					i = j;
					break;
				}
			}
		}
		out.push(...now.pieces.filter((p) => p.text));
	}
	return out;
}

const STARTS_WITH_LINK = /^[<xo]?(?:--|==|-\.|~~~)/;
const ENDS_WITH_LINK = /(?:--+[-xo>]|==+[=xo>]|\.-[xo>]?|~~~)$/;

function groupOf(text: string): DiagramNode {
	const rest = text.trim();
	const id = NAME.exec(rest)?.[0];
	const box = id ? shape(rest.slice(id.length).trimStart()) : null;
	return id && box?.label
		? { id, label: box.label }
		: { id: plain(rest), label: plain(rest) };
}

export function parseDiagram(source: string): Diagram {
	const lines = source.replace(/\r\n?/g, "\n").split("\n");
	const labels = new Map<string, string>();
	const edges: DiagramEdge[] = [];
	const unread: number[] = [];
	const groups = new Map<string, { label: string; inside: string | null }>();
	const home = new Map<string, string>();
	const open: string[] = [];
	let kind: Diagram["kind"] = "empty";

	let first = lines.findIndex((l) => l.trim());
	if (lines[first]?.trim() === "---") {
		const close = lines.indexOf("---", first + 1);
		if (close !== -1) first = close + 1;
	}
	const pieces = piecesOf(lines, first);
	const named = new Set<string>();
	for (let i = 0; i < pieces.length; i++) {
		const piece = pieces[i];
		if (!piece) continue;
		let part = piece.text;
		if (kind === "empty") {
			if (part.startsWith("%%")) continue;
			if (OTHER.test(part)) {
				return { kind: "other", nodes: [], edges: [], loose: [], unread: [] };
			}
			const header = HEADER.exec(part)?.[0];
			kind = header ? "flowchart" : "no-header";
			part = part.slice(header?.length ?? 0).trim();
			if (!part) continue;
		}
		if (PASSED_OVER.test(part)) continue;
		if (/^end$/i.test(part)) {
			open.pop();
			continue;
		}
		const title = /^subgraph\b(.*)$/s.exec(part)?.[1];
		if (title !== undefined) {
			const g = groupOf(title);
			const id = g.id || `group ${groups.size + 1}`;
			groups.set(id, { label: g.label, inside: open.at(-1) ?? null });
			open.push(id);
			continue;
		}
		let read = statement(part);
		// A connection can go on in the next line, and its text can have a semicolon.
		let whole = part;
		for (let j = i + 1; j < pieces.length; j++) {
			const next = pieces[j];
			if (!next || (read && !STARTS_WITH_LINK.test(next.text))) break;
			whole += next.after + next.text;
			const longer = statement(whole);
			if (longer) {
				read = longer;
				i = j;
			} else if (!ENDS_WITH_LINK.test(next.text)) break;
		}
		if (!read) {
			if (unread.at(-1) !== piece.line + 1) unread.push(piece.line + 1);
			continue;
		}
		for (const { id, label } of read.nodes) {
			if (label || !labels.has(id)) labels.set(id, label || id);
			const at = open.at(-1);
			if (at && at !== id && !home.has(id)) home.set(id, at);
		}
		for (const id of read.named) named.add(id);
		edges.push(...read.edges);
	}

	const linked = new Set(edges.flatMap((e) => [e.from, e.to]));
	for (const id of named) if (!linked.has(id)) labels.delete(id);
	/** Connected itself, or inside a group that is. */
	const connected = (id: string) => {
		const seen = new Set<string>();
		let at: string | null | undefined = id;
		while (at && !seen.has(at)) {
			if (linked.has(at)) return true;
			seen.add(at);
			at = groups.has(at) ? groups.get(at)?.inside : home.get(at);
		}
		return false;
	};
	const nodes = [...labels].map(([id, label]) => ({
		id,
		label: label === id ? (groups.get(id)?.label ?? label) : label,
	}));
	return {
		kind,
		nodes,
		edges,
		loose: nodes
			.filter((n) => !groups.has(n.id) && !connected(n.id))
			.map((n) => n.label),
		unread,
	};
}
