import { deckProblem, parseDeck } from "@slothprep/core/deck";
import { claimsNotToMake, houseRules } from "@slothprep/core/plan";
import {
	analyseDelivery,
	countTalks,
	type NotToSay,
	openTalks,
	rateTalk,
	reviewTalk,
	type Talk,
	type Talks,
	talkFacts,
	talkKey,
} from "@slothprep/core/presentation";
import { type Progress, schedule } from "@slothprep/core/schedule";
import { deckPath } from "@slothprep/core/workspace";
import { env } from "#/env";
import { stateDir } from "./drills.server";
import { confidentialNames } from "./mock.server";
import { workspace } from "./open.server";
import { readProgress } from "./progress.server";
import { voiceInstalled } from "./voice.server";

let opened: Talks | undefined;
const talks = () => {
	opened ??= openTalks(stateDir());
	return opened;
};

const summary = (t: Talk) => ({
	id: t.id,
	at: t.at,
	clear: t.review?.clear ?? null,
	seconds: analyseDelivery(t.slides, t.parts, t).seconds,
	limit: t.minutes * 60,
});

export function allDecks() {
	const given = talks().list();
	const { decks, problems } = workspace().decks();
	return {
		problems,
		finished: given.map((t) => t.id),
		decks: decks.map(({ id, deck }) => ({
			id,
			title: deck.title,
			slides: deck.slides.length,
			last: given.find((t) => t.deck === id)?.at ?? null,
		})),
	};
}

export function oneDeck(id: string) {
	const text = workspace().read(deckPath(id));
	if (text === null) return null;
	const deck = parseDeck(text);
	return {
		id,
		text,
		...deck,
		problem: deckProblem(deck),
		voice: voiceInstalled(),
		talks: talks()
			.list()
			.filter((t) => t.deck === id)
			.map(summary),
	};
}

/** Saves a deck. Changed by another program since, it is left as it is. */
export function putDeck(
	id: string | null,
	text: string,
	/** What the file said when it was opened. Null when there was none. */
	before: string | null,
): { saved: true; id: string } | { saved: false; now: string | null } {
	const deck = parseDeck(text);
	const problem = deckProblem(deck);
	if (problem) throw new Error(problem);
	const ws = workspace();
	const at = id ?? ws.newDeckId(deck.title);
	const now = ws.read(deckPath(at));
	if (now !== before) return { saved: false, now };
	ws.write(deckPath(at), text.endsWith("\n") ? text : `${text}\n`, {
		expected: before,
	});
	return { saved: true, id: at };
}

const notToSay = (): NotToSay => ({
	retracted: claimsNotToMake(workspace(), []),
	names: confidentialNames(),
});

/** Every reviewed talk, counted into progress. */
export function withTalks(before: Progress): Progress {
	try {
		return countTalks(before, talks().list(), notToSay);
	} catch {
		// A file with what not to say cannot be read, and the talk waits for it.
		// Everything else that was practised does not.
		return before;
	}
}

// Like scoring, a review goes on without the page that asked for it.
const running = new Set<string>();
const failed = new Map<string, string>();

export function startTalkReview(id: string): void {
	const talk = talks().get(id);
	if (!talk || running.has(id)) return;
	running.add(id);
	failed.delete(id);
	const ws = workspace();
	reviewTalk(talk, {
		model: env.SLOTHPREP_GRADER_MODEL,
		retracted: claimsNotToMake(ws, []),
		rules: houseRules(ws),
	})
		// It is counted when progress is read, like drills and scores.
		.then((review) => talks().reviewed(id, review))
		.catch((e) => {
			failed.set(
				id,
				e instanceof Error ? e.message : "The talk could not be reviewed.",
			);
		})
		.finally(() => running.delete(id));
}

export function saveTalk(talk: Omit<Talk, "at" | "review" | "title">): void {
	if (talks().get(talk.id)) return;
	talks().save({
		...talk,
		title: talk.slides[0]?.title ?? talk.deck,
		at: new Date().toISOString(),
		review: null,
	});
	startTalkReview(talk.id);
}

export function talkReport(id: string) {
	const talk = talks().get(id);
	if (!talk) return null;
	const { progress, problem: progressProblem } = readProgress();
	const key = talkKey(talk);
	const due = progress
		? schedule(progress).find((i) => i.key === key)?.due
		: null;
	const known = talkFacts(talk, notToSay());
	return {
		...talk,
		...known,
		rating: talk.review && rateTalk(known.delivery, talk.review, known),
		due: due ?? null,
		progressProblem,
		running: running.has(id),
		problem: failed.get(id) ?? null,
	};
}
