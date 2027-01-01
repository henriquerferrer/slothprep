import { useCallback, useEffect, useState } from "react";

/**
 * State kept in this tab over a reload. Null until the browser has looked, so
 * the server never renders something else than the page.
 */
export function useStored<T extends object>(key: string, initial: () => T) {
	const [state, setState] = useState<{ key: string; value: T } | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only a new key starts over
	useEffect(() => {
		let value = initial();
		try {
			value = { ...value, ...JSON.parse(sessionStorage.getItem(key) ?? "{}") };
		} catch {
			// Storage can be off or hold something else; then this starts empty.
		}
		setState({ key, value });
	}, [key]);
	useEffect(() => {
		if (!state) return;
		try {
			sessionStorage.setItem(state.key, JSON.stringify(state.value));
		} catch {
			// It then lasts as long as the page.
		}
	}, [state]);
	const change = useCallback(
		(part: Partial<T>) =>
			setState((s) => s && { ...s, value: { ...s.value, ...part } }),
		[],
	);
	return [state?.key === key ? state.value : null, change] as const;
}
