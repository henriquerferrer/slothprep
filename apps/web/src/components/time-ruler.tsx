import { clock } from "@slothprep/core/dates";
import { cn } from "#/lib/utils";

/**
 * slothprep's one scale for time: how long something took, or has taken so far,
 * against its limit. Ticks every `tick` seconds, a flag at the limit.
 */
export function TimeRuler({
	seconds,
	limit = 120,
	tick = 15,
	label,
	className,
}: {
	seconds: number;
	limit?: number;
	tick?: number;
	label: string;
	className?: string;
}) {
	const span = Math.max(limit * 1.25, seconds);
	const at = (s: number) => `${(s / span) * 100}%`;
	const over = seconds > limit;
	const ticks = Array.from(
		{ length: Math.min(60, Math.floor(span / tick)) },
		(_, i) => (i + 1) * tick,
	);
	return (
		<div className={className}>
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-muted-foreground">{label}</span>
				<span className={cn("tabular font-semibold", over && "text-amber")}>
					{clock(seconds)}
					<span className="font-normal text-muted-foreground">
						{" "}
						of {clock(limit)}
					</span>
				</span>
			</div>
			<div aria-hidden className="relative mt-1.5 h-5 border-control border-b">
				<div
					className={cn(
						"absolute bottom-0 left-0 h-2.5 transition-[width] duration-500",
						over ? "bg-amber" : "bg-canopy",
					)}
					style={{ width: at(seconds) }}
				/>
				{ticks.map((t) => (
					<span
						key={t}
						className={cn(
							"absolute bottom-0 w-px bg-control",
							t % (tick * 4) === 0 ? "h-4" : "h-1.5",
						)}
						style={{ left: at(t) }}
					/>
				))}
				<span
					className="absolute bottom-0 h-5 w-0.5 bg-foreground"
					style={{ left: at(limit) }}
				/>
			</div>
		</div>
	);
}
