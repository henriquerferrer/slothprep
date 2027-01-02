import { useBlocker } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { Button } from "./ui";

/** Asks before the page is left while something typed is not saved. */
export function Unsaved({
	dirty,
	onStay,
}: {
	dirty: boolean;
	/** Gives the focus back to where the person was. */
	onStay: () => void;
}) {
	const blocker = useBlocker({
		shouldBlockFn: () => dirty,
		enableBeforeUnload: () => dirty,
		withResolver: true,
	});
	const box = useRef<HTMLDivElement>(null);
	const { reset } = blocker;
	// To save is to stay. Without this, a press of Back that waits for an answer
	// leaves the address of the other page.
	useEffect(() => {
		const form = box.current?.closest("form");
		if (!form || !reset) return;
		form.addEventListener("submit", reset);
		return () => form.removeEventListener("submit", reset);
	}, [reset]);
	if (blocker.status !== "blocked") return null;
	return (
		<div
			ref={box}
			role="alertdialog"
			aria-label="Unsaved edits"
			className="grid gap-3 rounded-lg bg-sunken p-4"
		>
			<p className="font-bold">Your edits are not saved.</p>
			<div className="flex flex-wrap gap-3">
				<Button
					type="button"
					autoFocus
					onClick={() => {
						blocker.reset();
						onStay();
					}}
				>
					Keep editing
				</Button>
				<Button type="button" variant="quiet" onClick={blocker.proceed}>
					Discard edits
				</Button>
			</div>
		</div>
	);
}
