import type { KeyboardEvent, ReactNode } from "react";

/** A row of tabs with the arrow-key behaviour people expect of one. */
export function Tabs({
	label,
	tabs,
	value,
	onChange,
	children,
	className,
}: {
	label: string;
	tabs: readonly { id: string; label: string }[];
	value: string;
	onChange: (id: string) => void;
	children: ReactNode;
	className?: string;
}) {
	// An id cannot have spaces.
	const name = label.replace(/\s+/g, "-");
	function move(e: KeyboardEvent) {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
		if (!step) return;
		const i = tabs.findIndex((t) => t.id === value);
		const next = tabs[(i + step + tabs.length) % tabs.length];
		if (!next) return;
		e.preventDefault();
		onChange(next.id);
		document.getElementById(`tab-${name}-${next.id}`)?.focus();
	}
	return (
		<div className={className}>
			<div
				role="tablist"
				aria-label={label}
				className="flex shrink-0 overflow-x-auto"
				onKeyDown={move}
			>
				{tabs.map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						id={`tab-${name}-${t.id}`}
						aria-selected={t.id === value}
						aria-controls={`panel-${name}`}
						tabIndex={t.id === value ? 0 : -1}
						onClick={() => onChange(t.id)}
						className="min-h-11 cursor-pointer whitespace-nowrap rounded-t-lg px-4 text-muted-foreground hover:bg-lichen aria-selected:bg-surface aria-selected:font-semibold aria-selected:text-foreground"
					>
						{t.label}
					</button>
				))}
			</div>
			<div
				role="tabpanel"
				id={`panel-${name}`}
				aria-labelledby={`tab-${name}-${value}`}
				className="min-h-0 flex-1 overflow-hidden rounded-b-lg rounded-tr-lg border border-control bg-surface"
			>
				{children}
			</div>
		</div>
	);
}
