import type { DraftStamp, Files } from "@slothprep/core/attempts";
import { useEffect, useSyncExternalStore } from "react";
import { saveDraft } from "#/server/drills";

const PAUSE = 600;
const RETRY = 3000;

type State = "typing" | "saved" | "failed" | "refused";

/** The code being written in one open page. Saved shortly after typing stops. */
export class Draft {
	files: Files;
	state: State = "saved";
	refusal = "";
	#id: string;
	#writer = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
	#seq = 0;
	#base: DraftStamp["base"];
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

	/** Makes a request that carries the code, and keeps track of whether it got there. */
	async send<T extends { refusal: string | null }>(
		request: (data: {
			id: string;
			files: Files;
			stamp: DraftStamp;
		}) => Promise<T>,
	): Promise<T> {
		clearTimeout(this.#timer);
		const sent = this.files;
		const wasUnsaved = this.unsaved;
		const stamp = { writer: this.#writer, seq: ++this.#seq, base: this.#base };
		try {
			const reply = await request({ id: this.#id, files: sent, stamp });
			if (reply.refusal !== null) {
				this.refusal = reply.refusal;
				unsaved.delete(this.#id);
				this.#to("refused");
			} else if (this.files === sent) {
				unsaved.delete(this.#id);
				this.#to("saved");
			}
			return reply;
		} catch (e) {
			if (wasUnsaved || this.files !== sent) {
				this.#to("failed");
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

	/** Browsers only finish a small request after the page is gone. */
	get tooLongToSendOnLeaving() {
		return (
			this.unsaved &&
			new Blob([JSON.stringify(JSON.stringify(this.files))]).size > 60_000
		);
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

export const openDraft = (id: string, files: Files, base: DraftStamp["base"]) =>
	unsaved.get(id) ?? new Draft(id, files, base);

export function useDraftState(draft: Draft): State {
	useEffect(() => {
		const leave = (e: Event) => {
			const ask = e.type === "beforeunload" && draft.tooLongToSendOnLeaving;
			if (ask) e.preventDefault();
			void draft.save({ leaving: !ask });
		};
		// Before unloading, so the save is sent ahead of a reload's request.
		window.addEventListener("beforeunload", leave);
		window.addEventListener("pagehide", leave);
		return () => {
			window.removeEventListener("beforeunload", leave);
			window.removeEventListener("pagehide", leave);
			void draft.save();
		};
	}, [draft]);
	return useSyncExternalStore(
		draft.subscribe,
		() => draft.state,
		() => "saved" as const,
	);
}
