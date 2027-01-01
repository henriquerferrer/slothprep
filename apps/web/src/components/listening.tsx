import { Mic } from "lucide-react";
import { useEffect, useRef } from "react";
import { type Hearing, hearingText } from "#/lib/audio/use-microphone";

/** Shows that the microphone is on and that it hears something. */
export function Listening({
	state,
	level,
}: {
	state: Hearing;
	level: () => number;
}) {
	const bar = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		let frame = 0;
		const draw = () => {
			if (bar.current) bar.current.style.transform = `scaleX(${level()})`;
			frame = requestAnimationFrame(draw);
		};
		draw();
		return () => cancelAnimationFrame(frame);
	}, [level]);
	return (
		<p className="flex min-h-11 items-center gap-3 font-semibold">
			<Mic aria-hidden className="size-5 text-canopy" />
			{hearingText(state)}
			<span
				aria-hidden
				className="h-1.5 w-28 overflow-hidden rounded-full bg-lichen"
			>
				<span
					ref={bar}
					className="block size-full origin-left scale-x-0 bg-canopy"
				/>
			</span>
		</p>
	);
}
