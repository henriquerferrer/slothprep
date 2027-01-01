import { useEffect, useState } from "react";

// Small choices that should be the same next time, in this browser.

export function remember(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Storage can be off; then it is asked again.
	}
}

/** Null on the server and until the browser has looked. */
export function useRemembered(key: string): string | null {
	const [value, setValue] = useState<string | null>(null);
	useEffect(() => {
		try {
			setValue(localStorage.getItem(key));
		} catch {}
	}, [key]);
	return value;
}
