import { randomUUID } from "node:crypto";
import {
	chmodSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";
import { careerOpsStatus } from "./career-ops";
import { type Deck, parseDeck } from "./deck";
import { type Prep, parsePrep } from "./prep";
import { NOT_PREP } from "./prep-files";
import { QUESTION_BANK } from "./question-bank";
import { parseReport, type Report } from "./reports";
import {
	emptyProgress,
	type Progress,
	ProgressFormatError,
	parseProgress,
} from "./schedule";
import { parseSession, type Session, SessionFormatError } from "./sessions";
import { parseStoryBank } from "./stories";
import { slugify } from "./text";
import {
	type Interview,
	parseActiveInterviews,
	parseTracker,
	type TrackerRow,
} from "./tracker";

// The only module that touches the career-ops folder. Errors name a relative
// path and a reason, never what a file says.

export class WorkspaceError extends Error {
	override name = "WorkspaceError";
}

const PREP = "interview-prep";
const READABLE = [
	/^interview-prep\/.+/,
	/^reports\/[^/]+\.md$/,
	/^data\/(applications|active-interviews)\.md$/,
	/^(applications|active-interviews|cv|article-digest)\.md$/,
	/^modes\/(_custom|_profile)\.md$/,
];
// Files in interview-prep/ that are not about one company.
const LIVE_STATUS = /^(responded|interview|offer)$/i;

const PROGRESS = `${PREP}/progress.json`;
export const STORY_BANK = `${PREP}/story-bank.md`;
export const deckPath = (id: string) => `${PREP}/presentations/${id}.md`;

export interface FileProblem {
	path: string;
	reason: string;
}

export interface SessionEntry {
	id: string;
	session: Session;
}

export interface CompanyEntry {
	slug: string;
	company: string;
	role: string;
	status: string | null;
	prep: Prep | null;
	report: Report | null;
	sessionIds: string[];
	interviews: Interview[];
}

export type Workspace = ReturnType<typeof openWorkspace>;

const posix = (p: string) => p.split(sep).join("/");
const reasonOf = (e: unknown) =>
	e instanceof WorkspaceError ||
	e instanceof SessionFormatError ||
	e instanceof ProgressFormatError
		? e.message
		: "The file could not be read.";

// Older career-ops checkouts keep these at the top level.
const TABLES = {
	tracker: ["data/applications.md", "applications.md"],
	interviews: ["data/active-interviews.md", "active-interviews.md"],
} as const;

export function openWorkspace(dir: string | undefined) {
	const status = careerOpsStatus(dir);
	if (status.state !== "ok") {
		throw new WorkspaceError("career-ops is not connected.");
	}
	const root = realpathSync(status.root);

	const real = (abs: string): string | null => {
		try {
			return realpathSync(abs);
		} catch {
			return null;
		}
	};
	const inside = (base: string, abs: string) => {
		const rel = relative(base, abs);
		return rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep);
	};
	// interview-prep/ itself may be a link the user made on purpose.
	const prepRoot = () => real(join(root, PREP)) ?? join(root, PREP);

	/** File contents, or null when the file does not exist. */
	function read(path: string): string | null {
		const rel = posix(normalize(path));
		if (!READABLE.some((re) => re.test(rel))) {
			throw new WorkspaceError(`slothprep does not read ${rel}.`);
		}
		const abs = real(join(root, rel));
		if (!abs) return null;
		const resolved = posix(relative(root, abs));
		if (!inside(prepRoot(), abs) && !READABLE.some((re) => re.test(resolved))) {
			throw new WorkspaceError(
				`${rel} points outside the files slothprep reads.`,
			);
		}
		let bytes: Buffer;
		try {
			bytes = readFileSync(abs);
		} catch {
			throw new WorkspaceError(`${rel} could not be read.`);
		}
		try {
			// Strict, because saving a file decoded loosely would damage it.
			return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
				bytes,
			);
		} catch {
			throw new WorkspaceError(
				`${rel} is not UTF-8 text. Convert it to UTF-8 first.`,
			);
		}
	}

	/**
	 * Write a file under interview-prep/. Pass `expected` (what was read, or null
	 * for "must not exist") to refuse when the file changed in the meantime.
	 */
	function write(
		path: string,
		content: string,
		opts: { expected?: string | null } = {},
	): void {
		const rel = posix(normalize(path));
		if (!rel.startsWith(`${PREP}/`) || rel.endsWith("/")) {
			throw new WorkspaceError(`slothprep only writes inside ${PREP}/.`);
		}
		const abs = join(root, rel);
		// Check the closest folder that exists before creating any below it.
		let parent = dirname(abs);
		while (!real(parent) && parent !== root) parent = dirname(parent);
		const base = prepRoot();
		const realParent = real(parent) ?? root;
		const creatingPrep = realParent === root && !real(join(root, PREP));
		if (realParent !== base && !inside(base, realParent) && !creatingPrep) {
			throw new WorkspaceError(`${rel} points outside ${PREP}/.`);
		}
		try {
			mkdirSync(dirname(abs), { recursive: true });
		} catch {
			throw new WorkspaceError(`The folder for ${rel} could not be created.`);
		}
		const target = real(abs) ?? abs;
		if (target !== abs && !inside(base, target)) {
			throw new WorkspaceError(`${rel} points outside ${PREP}/.`);
		}
		const unchanged = () => {
			if (opts.expected !== undefined && read(rel) !== opts.expected) {
				throw new WorkspaceError(
					`${rel} changed since it was opened. Reload and try again.`,
				);
			}
		};
		unchanged();
		const tmp = `${target}.${randomUUID()}.tmp`;
		try {
			writeFileSync(tmp, content, { flag: "wx" });
			if (real(target)) chmodSync(tmp, statSync(target).mode);
			// Once more, as late as possible: another program may be writing too.
			unchanged();
			renameSync(tmp, target);
		} catch (e) {
			rmSync(tmp, { force: true });
			if (e instanceof WorkspaceError) throw e;
			throw new WorkspaceError(`${rel} could not be written.`);
		}
	}

	function list(dirPath: string, ext: string): string[] {
		try {
			return readdirSync(join(root, dirPath), { withFileTypes: true })
				.filter(
					(e) =>
						!e.isDirectory() && e.name.endsWith(ext) && !e.name.startsWith("."),
				)
				.map((e) => e.name.slice(0, -ext.length))
				.sort();
		} catch {
			return [];
		}
	}

	function stories() {
		const text = read(STORY_BANK);
		return { text, ...parseStoryBank(text ?? "") };
	}

	/** Newest first. */
	function sessions(): { sessions: SessionEntry[]; problems: FileProblem[] } {
		const out: SessionEntry[] = [];
		const problems: FileProblem[] = [];
		for (const id of list(`${PREP}/sessions`, ".md")) {
			if (id === "README") continue;
			const path = `${PREP}/sessions/${id}.md`;
			try {
				const text = read(path);
				if (text !== null) out.push({ id, session: parseSession(text) });
			} catch (e) {
				problems.push({ path, reason: reasonOf(e) });
			}
		}
		out.sort(
			(a, b) =>
				b.session.date.localeCompare(a.session.date) ||
				a.id.localeCompare(b.id),
		);
		return { sessions: out, problems };
	}

	function decks(): {
		decks: { id: string; text: string; deck: Deck }[];
		problems: FileProblem[];
	} {
		const found: { id: string; text: string; deck: Deck }[] = [];
		const problems: FileProblem[] = [];
		for (const id of list(`${PREP}/presentations`, ".md")) {
			try {
				const text = read(deckPath(id));
				const deck = parseDeck(text ?? "");
				if (text && deck.slides.length > 0) found.push({ id, text, deck });
			} catch (e) {
				problems.push({ path: deckPath(id), reason: reasonOf(e) });
			}
		}
		return { decks: found, problems };
	}

	/** A file name for a new deck that no file has yet. */
	function newDeckId(title: string): string {
		const base = slugify(title).slice(0, 80) || "presentation";
		const taken = new Set(list(`${PREP}/presentations`, ".md"));
		let id = base;
		for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
		return id;
	}

	/** What was practised and when it is due. A damaged file gives a problem. */
	function progress():
		| { progress: Progress; problem: null }
		| { progress: null; problem: FileProblem } {
		try {
			const text = read(PROGRESS);
			return {
				progress: text === null ? emptyProgress() : parseProgress(text),
				problem: null,
			};
		} catch (e) {
			return {
				progress: null,
				problem: { path: PROGRESS, reason: reasonOf(e) },
			};
		}
	}

	/** Throws, changing nothing, when the file cannot be read as progress. */
	function updateProgress(change: (p: Progress) => Progress): Progress {
		const text = read(PROGRESS);
		const before = text === null ? emptyProgress() : parseProgress(text);
		const after = change(before);
		if (after !== before) {
			write(PROGRESS, `${JSON.stringify(after, null, "\t")}\n`, {
				expected: text,
			});
		}
		return after;
	}

	/** Prep files follow career-ops' template; anything else is a general note. */
	const isCompanyPrep = (text: string) =>
		/^#\s+Interview Intel:/im.test(text) || /^###\s+Round\s+\d+:/im.test(text);

	function scanPrep() {
		const files: { name: string; text: string }[] = [];
		const problems: FileProblem[] = [];
		for (const name of list(PREP, ".md")) {
			if (NOT_PREP.has(name)) continue;
			const path = `${PREP}/${name}.md`;
			try {
				const text = read(path);
				if (text !== null) files.push({ name, text });
			} catch (e) {
				problems.push({ path, reason: reasonOf(e) });
			}
		}
		return { files, problems };
	}

	/** Files that could not be read and are missing from the lists. */
	const problems = (): FileProblem[] => [
		...[STORY_BANK, QUESTION_BANK, ...Object.values(TABLES).flat()].flatMap(
			(path) => {
				try {
					read(path);
					return [];
				} catch (e) {
					return [{ path, reason: reasonOf(e) }];
				}
			},
		),
		...scanPrep().problems,
		...sessions().problems,
		...decks().problems,
		...[progress().problem].filter((p) => p !== null),
	];

	function notes(): { id: string; title: string }[] {
		return scanPrep()
			.files.filter((f) => !isCompanyPrep(f.text))
			.map((f) => ({
				id: f.name,
				title: /^#\s+(.+)$/m.exec(f.text)?.[1]?.trim() ?? f.name,
			}));
	}

	/** The first of these files that exists; empty when it cannot be read. */
	function table(paths: readonly string[]): string {
		try {
			for (const path of paths) {
				const text = read(path);
				if (text !== null) return text;
			}
		} catch {
			// Listed by problems().
		}
		return "";
	}
	const tracker = (): TrackerRow[] => parseTracker(table(TABLES.tracker));
	const interviews = (): Interview[] =>
		parseActiveInterviews(table(TABLES.interviews));

	function report(path: string | null | undefined): Report | null {
		// One bad link in the tracker must not take the whole list down.
		try {
			const text = path ? read(path) : null;
			return text === null ? null : parseReport(text);
		} catch {
			return null;
		}
	}

	/** Every role with a prep file, a live application or a listed interview. */
	function companies(): CompanyEntry[] {
		const entries: CompanyEntry[] = [];
		const same = (a: string, b: string) => slugify(a) === slugify(b);
		const find = (company: string, role: string) => {
			const all = entries.filter((e) => same(e.company, company));
			return (
				all.find((e) => same(e.role, role)) ??
				(all.length === 1 && (!role || !all[0]?.role) ? all[0] : undefined)
			);
		};
		const ensure = (company: string, role: string): CompanyEntry => {
			const found = find(company, role);
			if (found) {
				found.role ||= role;
				return found;
			}
			const base =
				[company, role].map(slugify).filter(Boolean).join("-") || "company";
			let slug = base;
			for (let n = 2; entries.some((e) => e.slug === slug); n++)
				slug = `${base}-${n}`;
			const entry: CompanyEntry = {
				slug,
				company,
				role,
				status: null,
				prep: null,
				report: null,
				sessionIds: [],
				interviews: [],
			};
			entries.push(entry);
			return entry;
		};

		const rows = tracker();
		const reportFiles = list("reports", ".md");
		for (const { name, text } of scanPrep().files) {
			if (!isCompanyPrep(text)) continue;
			const prep = parsePrep(text);
			const file =
				prep.reportNumber === null
					? undefined
					: reportFiles.find(
							(f) => Number.parseInt(f, 10) === prep.reportNumber,
						);
			entries.push({
				slug: name,
				company: prep.company || name,
				role: prep.role,
				status: null,
				prep,
				report: report(file && `reports/${file}.md`),
				sessionIds: [],
				interviews: [],
			});
		}
		for (const row of rows) {
			const entry = LIVE_STATUS.test(row.status)
				? ensure(row.company, row.role)
				: find(row.company, row.role);
			if (!entry) continue;
			entry.status ??= row.status;
			entry.report ??= report(row.reportPath);
		}
		for (const i of interviews()) ensure(i.company, i.role).interviews.push(i);
		for (const { id, session } of sessions().sessions) {
			const sameCompany = entries.filter((e) =>
				same(e.company, session.company),
			);
			const entry =
				sameCompany.find((e) => same(e.role, session.role)) ??
				(sameCompany.length === 1 ? sameCompany[0] : undefined);
			entry?.sessionIds.push(id);
		}
		return entries.sort((a, b) => a.company.localeCompare(b.company));
	}

	return {
		decks,
		newDeckId,
		root,
		read,
		write,
		list,
		stories,
		sessions,
		progress,
		updateProgress,
		notes,
		problems,
		tracker,
		interviews,
		companies,
	};
}
