import { plainDiagram, type Diagram as Read } from "@slothprep/core/diagram";
import {
	type CSSProperties,
	useEffect,
	useId,
	useState,
	useSyncExternalStore,
} from "react";

// Mermaid is large, so only a page with a diagram loads it, and never the server.
const load = import.meta.env.SSR ? null : () => import("mermaid");

const dark = () => window.matchMedia("(prefers-color-scheme: dark)");
const useDark = () =>
	useSyncExternalStore(
		(change) => {
			const query = dark();
			query.addEventListener("change", change);
			return () => query.removeEventListener("change", change);
		},
		() => dark().matches,
		() => false,
	);

/** Our colours as Mermaid can read them: it does not know oklch. */
function colours(names: readonly string[]): string[] {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	const probe = document.createElement("span");
	document.body.append(probe);
	try {
		return names.map((name) => {
			probe.style.color = `var(--${name})`;
			if (!pen) return "#888888";
			pen.fillStyle = getComputedStyle(probe).color;
			pen.fillRect(0, 0, 1, 1);
			const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data;
			return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
		});
	} finally {
		probe.remove();
	}
}

/**
 * The drawing of a Mermaid text. What is on it has to be said in words next to
 * it, because screen readers only hear that it is there.
 */
export function Drawing({ text }: { text: string }) {
	const id = `diagram${useId().replace(/\W/g, "")}`;
	const isDark = useDark();
	const [drawn, setDrawn] = useState<
		{ svg: string } | { failed: string } | null
	>(null);
	useEffect(() => {
		if (!text.trim() || !load) return setDrawn(null);
		let current = true;
		const timer = setTimeout(async () => {
			try {
				const { default: mermaid } = await load();
				const [surface, sunken, foreground, control, background] = colours([
					"surface",
					"sunken",
					"foreground",
					"control",
					"background",
				]);
				mermaid.initialize({
					startOnLoad: false,
					securityLevel: "strict",
					suppressErrorRendering: true,
					theme: "base",
					themeVariables: {
						darkMode: isDark,
						background,
						primaryColor: surface,
						primaryTextColor: foreground,
						primaryBorderColor: control,
						lineColor: control,
						textColor: foreground,
						clusterBkg: sunken,
						clusterBorder: control,
						edgeLabelBackground: background,
						fontFamily: getComputedStyle(document.body).fontFamily,
					},
				});
				const { svg } = await mermaid.render(id, plainDiagram(text));
				// The frame around it has the name for screen readers.
				const quiet = svg
					.replace(/^(<svg[^>]*?)\srole="[^"]*"/, "$1")
					.replace(/^<svg/, '<svg aria-hidden="true"')
					// A link would take the focus and lead out of the room.
					.replace(/<(\/?)a(?=[\s>])/g, "<$1g");
				if (current) setDrawn({ svg: quiet });
			} catch (e) {
				// Mermaid says where and what, then shows the line once more.
				const [failed = ""] = String(e instanceof Error ? e.message : "").split(
					"\n",
				);
				if (current) setDrawn({ failed });
			}
		}, 400);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [text, id, isDark]);
	if (drawn === null) return null;
	// As wide as there is room, and scrolled before it gets too small to read.
	const wide = Number(
		("svg" in drawn && /max-width:\s*([\d.]+)px/.exec(drawn.svg)?.[1]) || 0,
	);
	return "failed" in drawn ? (
		<p className="break-words text-muted-foreground">
			Mermaid cannot draw this yet.{" "}
			{/^Error at line/.test(drawn.failed)
				? drawn.failed
				: "Check the last line you changed."}
		</p>
	) : (
		<div
			role="img"
			aria-label="The diagram. Its parts are also listed in words."
			// biome-ignore lint/a11y/noNoninteractiveTabindex: it is scrolled with the arrow keys
			tabIndex={0}
			style={{ "--least": `${Math.round(wide * 0.7)}px` } as CSSProperties}
			className="max-h-[36rem] overflow-auto [&_svg]:mx-auto [&_svg]:min-w-(--least)"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: made by Mermaid, which cleans it in strict mode
			dangerouslySetInnerHTML={{ __html: drawn.svg }}
		/>
	);
}

/** What the drawing shows, in words. */
export function DiagramParts({ diagram }: { diagram: Read }) {
	const { kind, nodes, edges, loose, unread } = diagram;
	if (kind === "other") {
		return (
			<p>
				This is not a flowchart, so its parts are not counted. Start with{" "}
				<code>flowchart LR</code> to have them checked.
			</p>
		);
	}
	const label = new Map(nodes.map((n) => [n.id, n.label]));
	return (
		<div className="grid gap-2">
			{kind === "no-header" && (
				<p className="text-clay">
					The first line has to be <code>flowchart LR</code>.
				</p>
			)}
			{loose.length > 0 && (
				<p className="text-clay">
					Nothing connects to {new Intl.ListFormat("en").format(loose)}.
				</p>
			)}
			{unread.map((n) => (
				<p key={n} className="text-clay">
					Line {n} could not be read.
				</p>
			))}
			{edges.length > 0 && (
				<ul className="gap-x-8 text-muted-foreground sm:columns-2 [&>li]:break-inside-avoid [&>li]:pb-1">
					{edges.map((e, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: two connections can be the same
						<li key={i}>
							{label.get(e.from)} to {label.get(e.to)}
							{e.label && `, ${e.label}`}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
