import { useSyncExternalStore } from "react";

// One status line in the shell, read out by screen readers when it changes.
let message = "";
const listeners = new Set<() => void>();

export function announce(text: string) {
	message = text;
	for (const listener of listeners) listener();
}

export const useAnnouncement = () =>
	useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => message,
		() => "",
	);
