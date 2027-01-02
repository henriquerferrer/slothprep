import { useCallback, useEffect, useState } from "react";

/** "tab" ends with the tab, "browser" stays until it is forgotten. */
const storage = (where: "tab" | "browser") =>
	where === "tab" ? sessionStorage : localStorage;

/** Forgets what `useStored` kept under this name. */
export function forgetStored(key: string, where: "tab" | "browser" = "tab") {
	try {
		storage(where).removeItem(key);
	} catch {
		// Then there is nothing to forget.
	}
}

/**
 * State kept in this browser over a reload. Null until the browser has looked, so
 * the server never renders something else than the page.
 */
export function useStored<T extends object>(
	key: string,
	initial: () => T,
	where: "tab" | "browser" = "tab",
) {
	const [state, setState] = useState<{
		key: string;
		value: T;
		/** It came from another tab, which has saved it already. */
		theirs?: boolean;
	} | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only a new key starts over
	useEffect(() => {
		let value = initial();
		try {
			value = { ...value, ...JSON.parse(storage(where).getItem(key) ?? "{}") };
		} catch {
			// Storage can be off or hold something else; then this starts empty.
		}
		setState({ key, value });
	}, [key]);
	useEffect(() => {
		// Writing theirs again could put old text over what they wrote since.
		if (!state || state.theirs) return;
		try {
			storage(where).setItem(state.key, JSON.stringify(state.value));
		} catch {
			// It then lasts as long as the page.
		}
	}, [state, where]);
	const change = useCallback(
		(part: Partial<T>) =>
			setState((s) => s && { key: s.key, value: { ...s.value, ...part } }),
		[],
	);
	// Written in another tab. Without this, the next key pressed here would
	// bring back what stood here before.
	useEffect(() => {
		if (where === "tab") return;
		const take = (e: StorageEvent) => {
			if (e.key !== key || !e.newValue) return;
			try {
				const value = JSON.parse(e.newValue);
				setState(
					(s) =>
						s && { key: s.key, value: { ...s.value, ...value }, theirs: true },
				);
			} catch {
				// Not written by this app.
			}
		};
		window.addEventListener("storage", take);
		return () => window.removeEventListener("storage", take);
	}, [key, where]);
	return [state?.key === key ? state.value : null, change] as const;
}
