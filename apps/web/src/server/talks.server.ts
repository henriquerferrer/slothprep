import { claimedIn } from "@slothprep/core/claims";
import { deckProblem, parseDeck } from "@slothprep/core/deck";
import { measureAnswer } from "@slothprep/core/measure";
import { claimsNotToMake, houseRules } from "@slothprep/core/plan";
import {
	analyseDelivery,
	openTalks,
	rateTalk,
	reviewTalk,
	type Talk,
	type Talks,
} from "@slothprep/core/presentation";
import { record, schedule, withdraw } from "@slothprep/core/schedule";
import { deckPath } from "@slothprep/core/workspace";
import { env } from "#/env";
import { stateDir } from "./drills.server";
import { confidentialNames } from "./mock.server";
import { workspace } from "./open.server";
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

export function putDeck(
	id: string | null,
	text: string,
	before: string | null,
) {
	const deck = parseDeck(text);
	const problem = deckProblem(deck);
	if (problem) throw new Error(problem);
	const ws = workspace();
	const at = id ?? ws.newDeckId(deck.title);
	ws.write(deckPath(at), text.endsWith("\n") ? text : `${text}\n`, {
		expected: id === null ? null : before,
	});
	return at;
}

/** Everything about a talk that is worked out anew each time it is shown. */
function facts(talk: Talk) {
	const said = talk.parts.map((p) => p.text).join("\n");
	return {
		delivery: analyseDelivery(talk.slides, talk.parts, talk),
		claims: claimsNotToMake(workspace(), []).filter((c) => claimedIn(said, c)),
		names: measureAnswer(said, { seconds: 0, names: confidentialNames() })
			.names,
	};
}

// Like scoring, a review goes on without the page that asked for it.
const running = new Set<string>();
const failed = new Map<string, string>();

function count(talk: Talk) {
	if (!talk.review) return;
	const { delivery, claims, names } = facts(talk);
	const rating = rateTalk(delivery, talk.review, { claims, names });
	workspace().updateProgress((p) =>
		record(
			withdraw(p, talk.id),
			{ key: `talk:${talk.deck}`, kind: "talk", title: talk.title },
			{
				ref: talk.id,
				at: talk.at,
				rating,
				seconds: delivery.seconds,
				limit: delivery.limit,
			},
		),
	);
}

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
		.then((review) => {
			talks().reviewed(id, review);
			count({ ...talk, review });
		})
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
	const { progress } = workspace().progress();
	const due = progress
		? schedule(progress).find((i) => i.key === `talk:${talk.deck}`)?.due
		: null;
	const known = facts(talk);
	return {
		...talk,
		...known,
		rating:
			talk.review &&
			rateTalk(known.delivery, talk.review, {
				claims: known.claims,
				names: known.names,
			}),
		due: due ?? null,
		running: running.has(id),
		problem: failed.get(id) ?? null,
	};
}
