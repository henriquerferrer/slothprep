import type { ChildProcess } from "node:child_process";
import type { Socket } from "node:net";

/**
 * A program that runs for a long time must not keep a stopped server alive.
 * While a request is open its timer does. Afterwards the server may end, and
 * the program ends when it sees that its input is closed.
 */
export function letGo(child: ChildProcess) {
	child.unref();
	for (const pipe of [child.stdin, child.stdout]) {
		// Node types the pipes as streams; they are sockets.
		(pipe as Socket | null)?.unref?.();
	}
}
