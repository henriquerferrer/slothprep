import { useEffect, useState } from "react";

/**
 * True a moment after `open`. The second half of a double click on the button
 * that opens a question can land on the one that cannot be undone.
 */
export function useArmed(open: boolean): boolean {
	const [armed, setArmed] = useState(false);
	useEffect(() => {
		if (!open) return setArmed(false);
		const timer = setTimeout(() => setArmed(true), 700);
		return () => clearTimeout(timer);
	}, [open]);
	return armed;
}
