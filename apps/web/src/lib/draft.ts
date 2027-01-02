import type { DraftStamp, Files } from "@slothprep/core/attempts";
import {
	DraftStampSchema,
	place,
	type Taken,
	TakenSchema,
} from "@slothprep/core/draft-stamp";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { saveDraft } from "#/server/drills";

const PAUSE = 600;
const RETRY = 3000;

type State = "typing" | "saved" | "failed" | "refused";

/** The code being written in one open page. Saved shortly after typing stops. */
export class Draft {
	files: Files;
	state: State = "saved";
	refusal = "";
	/** Changes of an assistant that were applied on this page, as "n/edit". */
	taken: ReadonlySet<string> = new Set();
	/** Those of them that the server does not know yet. */
	#untold: Taken[] = [];
	#id: string;
	#writer = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
	#seq = 0;
	#base: DraftStamp["base"];
	#after: DraftStamp["after"];
	#timer: ReturnType<typeof setTimeout> | undefined;
	#listeners = new Set<() => void>();

	constructor(id: string, files: Files, base: DraftStamp["base"]) {
		this.#id = id;
		this.files = files;
		this.#base = base;
	}

	get unsaved() {
		return this.state === "typing" || this.state === "failed";
	}

	edit(path: string, text: string) {
		this.files = { ...this.files, [path]: text };
		if (this.state === "refused") return;
		unsaved.set(this.#id, this);
		this.#to("typing");
		this.#later(PAUSE);
	}

	/** The newest code is that of an applied change. Saved at once. */
	take(n: number, edit: number) {
		this.taken = new Set(this.taken).add(`${n}/${edit}`);
		const key = Math.random().toString(36).slice(2);
		this.#untold.push({ key, n, edit, files: this.files });
		if (this.state === "refused") return;
		unsaved.set(this.#id, this);
		this.#to("typing");
		void this.save();
	}

	/** Makes a request that carries the code, and keeps track of whether it got there. */
	async send<T extends { refusal: string | null }>(
		request: (data: {
			id: string;
			files: Files;
			stamp: DraftStamp;
			taken: Taken[];
		}) => Promise<T>,
	): Promise<T> {
		clearTimeout(this.#timer);
		const sent = this.files;
		const taken = [...this.#untold];
		const wasUnsaved = this.unsaved;
		this.#seq++;
		const stamp = this.#stamp();
		try {
			const reply = await request({ id: this.#id, files: sent, stamp, taken });
			if (reply.refusal !== null) {
				this.refusal = reply.refusal;
				unsaved.delete(this.#id);
				this.#to("refused");
				return reply;
			}
			this.#untold = this.#untold.filter((t) => !taken.includes(t));
			if (this.files === sent && this.#untold.length === 0) {
				unsaved.delete(this.#id);
				forgetCopy(this.#id);
				this.#to("saved");
			}
			return reply;
		} catch (e) {
			if (wasUnsaved || this.files !== sent) {
				this.#to("failed");
				if (this.files === sent) this.keep("tried");
				this.#later(RETRY);
			}
			throw e;
		}
	}

	async save(opts: { leaving?: boolean } = {}) {
		if (!this.unsaved) return;
		await this.send((data) =>
			saveDraft({
				data,
				...(opts.leaving
					? { fetch: (url, init) => fetch(url, { ...init, keepalive: true }) }
					: {}),
			}),
		).catch(() => {
			// Shown by the state, and tried again.
		});
	}

	/** Saves everything typed so far. False when that did not work. */
	async settle(): Promise<boolean> {
		do await this.save();
		while (this.state === "typing");
		return this.state === "saved";
	}

	#stamp(): DraftStamp {
		return {
			writer: this.#writer,
			seq: this.#seq,
			base: this.#base,
			...(this.#after && { after: this.#after }),
		};
	}

	/**
	 * Leaves a copy of unsaved code in this browser. A save may reach the server
	 * after the next page has asked for the code, or never.
	 *
	 * The copy carries the number of the save with exactly this code: the one just
	 * tried, or the one about to be sent. Any later save may hold more.
	 */
	keep(save: "tried" | "next") {
		if (!this.unsaved) return;
		const copy: Copy = {
			files: this.files,
			taken: this.#untold,
			stamp: { ...this.#stamp(), seq: this.#seq + (save === "next" ? 1 : 0) },
		};
		try {
			localStorage.setItem(copyKey(this.#id), JSON.stringify(copy));
		} catch {
			// No room or not allowed. The save is still sent.
		}
	}

	/** Goes on with a copy. `server` says who wrote the code that is saved now. */
	static resume(
		id: string,
		{ files, stamp, taken }: Copy,
		server: DraftStamp["base"],
	) {
		const draft = new Draft(id, files, server);
		draft.#after = { writer: stamp.writer, seq: stamp.seq };
		draft.#untold = taken;
		draft.taken = new Set(taken.map((t) => `${t.n}/${t.edit}`));
		draft.state = "typing";
		unsaved.set(id, draft);
		draft.#later(0);
		return draft;
	}

	#later(ms: number) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.save(), ms);
	}

	#to(state: State) {
		this.state = state;
		for (const listener of this.#listeners) listener();
	}

	subscribe = (listener: () => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};
}

// Code that has not reached the server yet. It outlives the page it was typed
// on, so a failed save is still tried again after leaving.
const unsaved = new Map<string, Draft>();

/** Saves what is left from an earlier visit, before the attempt is loaded. */
export async function settleDraft(id: string) {
	await unsaved.get(id)?.save();
}

const CopySchema = z.object({
	files: z.record(z.string(), z.string()),
	stamp: DraftStampSchema,
	taken: z.array(TakenSchema).default([]),
});
type Copy = z.infer<typeof CopySchema>;
const copyKey = (id: string) => `slothprep-code-${id}`;

function forgetCopy(id: string) {
	try {
		localStorage.removeItem(copyKey(id));
	} catch {
		// Storage is not allowed, so there is no copy.
	}
}

/** What a page left behind, if the server has nothing newer. */
function copyLeft(id: string, server: DraftStamp["base"]): Copy | null {
	try {
		const copy = CopySchema.parse(
			JSON.parse(localStorage.getItem(copyKey(id)) ?? ""),
		);
		const newer =
			place(copy.stamp, server) === "next" &&
			!(server?.writer === copy.stamp.writer && server.seq === copy.stamp.seq);
		if (newer) return copy;
		forgetCopy(id);
	} catch {
		// None, or not ours.
	}
	return null;
}

/** `server` says who wrote the code in `files`. */
export function openDraft(
	id: string,
	files: Files,
	server: DraftStamp["base"],
): Draft {
	if (typeof window === "undefined") return new Draft(id, files, server);
	const kept = unsaved.get(id);
	if (kept) return kept;
	const copy = copyLeft(id, server);
	return copy ? Draft.resume(id, copy, server) : new Draft(id, files, server);
}

export function useDraftState(draft: Draft): State {
	useEffect(() => {
		const leave = () => {
			draft.keep("next");
			void draft.save({ leaving: true });
		};
		// Before unloading, so the save is sent ahead of a reload's request.
		window.addEventListener("beforeunload", leave);
		window.addEventListener("pagehide", leave);
		return () => {
			window.removeEventListener("beforeunload", leave);
			window.removeEventListener("pagehide", leave);
			draft.keep("next");
			void draft.save();
		};
	}, [draft]);
	return useSyncExternalStore(
		draft.subscribe,
		() => draft.state,
		() => "saved" as const,
	);
}
