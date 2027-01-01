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

	/** What to send along with the next request that carries the code. */
	take() {
		clearTimeout(this.#timer);
		const sent = this.files;
		const stamp = { writer: this.#writer, seq: ++this.#seq, base: this.#base };
		return {
			data: { id: this.#id, files: sent, stamp },
			arrived: () => {
				if (this.files !== sent) return;
				unsaved.delete(this.#id);
				this.#to("saved");
			},
		};
	}

	async save(opts: { leaving?: boolean } = {}) {
		if (!this.unsaved) return;
		const { data, arrived } = this.take();
		try {
			const refusal = await saveDraft({
				data,
				...(opts.leaving
					? { fetch: (url, init) => fetch(url, { ...init, keepalive: true }) }
					: {}),
			});
			if (!refusal) return arrived();
			this.refusal = refusal;
			unsaved.delete(this.#id);
			this.#to("refused");
		} catch {
			this.#to("failed");
			this.#later(RETRY);
		}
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
		const leave = () => void draft.save({ leaving: true });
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
