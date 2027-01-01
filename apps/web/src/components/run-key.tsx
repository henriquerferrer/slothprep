import { useSyncExternalStore } from "react";

const never = () => () => {};

/** The keys that send or run something, by the names on this keyboard. */
export function RunKey() {
	const mac = useSyncExternalStore(
		never,
		() => /mac|iphone|ipad/i.test(navigator.userAgent),
		() => false,
	);
	return mac ? "Command and Enter" : "Ctrl and Enter";
}
