import { useSyncExternalStore } from "react";

// One status line in the shell, read out by screen readers when it changes.
let message = "";
const listeners = new Set<() => void>();

let clearing: ReturnType<typeof setTimeout> | undefined;

function say(text: string) {
	message = text;
	for (const listener of listeners) listener();
}

export function announce(text: string) {
	say(text);
	// Emptied again, or the same words would not be read out a second time.
	clearTimeout(clearing);
	clearing = setTimeout(() => say(""), 3000);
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
