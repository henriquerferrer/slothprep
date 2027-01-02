import { claimsNotToMake } from "@slothprep/core/plan";
import {
	answeredSince,
	type BankQuestion,
	bankOf,
	findingsOf,
	parseQuestionBank,
	QUESTION_BANK,
	updateQuestionBank,
} from "@slothprep/core/question-bank";
import { designOf, type Score, scorePath } from "@slothprep/core/score";
import type { Session } from "@slothprep/core/sessions";
import { workspace } from "./open.server";

const readBank = () => parseQuestionBank(workspace().read(QUESTION_BANK) ?? "");

/** What was asked at one company. Its page also does without the bank. */
export function askedAt(company: string): BankQuestion[] {
	try {
		return bankOf(readBank(), company);
	} catch {
		return [];
	}
}

/** Every question, with the company it stands under. */
export function questionBank() {
	try {
		const companies = workspace().companies();
		return {
			problem: null,
			questions: readBank().map((q) => ({
				...q,
				slug:
					companies.find((c) => bankOf([q], c.company).length > 0)?.slug ??
					null,
			})),
		};
	} catch (e) {
		return {
			problem: e instanceof Error ? e.message : "It could not be read.",
			questions: [],
		};
	}
}

/**
 * Marks how the questions of a scored session went. Practice only changes
 * questions that are in the bank; what a real interview asked is added, as
 * career-ops' debrief does.
 */
export function markBank(session: Session, score: Score): void {
	if (designOf(session)) return;
	const ws = workspace();
	const scored = ws
		.sessions()
		.sessions.filter((s) => ws.read(scorePath(s.id)) !== null)
		.map((s) => s.session);
	const findings = findingsOf(
		session,
		score.answers,
		claimsNotToMake(ws, ws.stories().stories),
	).map((f) => ({
		...f,
		outdated: answeredSince(session, scored, f.question),
	}));
	const text = ws.read(QUESTION_BANK);
	const real = session.source === "debrief";
	const next = updateQuestionBank(text ?? "", findings, {
		company: real || session.company !== "practice" ? session.company : null,
		add: real,
	});
	if (next !== (text ?? "")) ws.write(QUESTION_BANK, next, { expected: text });
}
