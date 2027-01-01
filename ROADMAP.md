# ROADMAP (index)

Direction-level view only. **Backlog items live one file each under
`roadmap/`** (`roadmap/<ID>.md`, e.g. `roadmap/F1.1.md`) — see the sweap
playbook's **Backlog format** section for the item schema (frontmatter:
`id`, `title`, `status`, `depends_on`, `review-dimensions`, optional `followup_of` /
`harm` / `premise` / `blocked` / `handoff`; body: `## Spec` +
`## Acceptance` — or `## Hand-off` for a `status: attended` item, a
planned human hand-off that is never dispatched to an agent). Status truth is
the item files; this index never carries per-item status. Dropped items move to
`roadmap/archive/`.

## Milestones (priority order)

Design: `docs/superpowers/specs/2026-11-04-slothprep-design.md`. Data model and
technology choices: `docs/superpowers/plans/2027-01-01-build-out.md`.

- F1 — Foundations and reading views: career-ops file readers, Today, Stories, Companies, History; story editing.
- F2 — Drill runner (levels, hidden tests, timer, snapshots) and FSRS scheduler with measured readiness.
- F3 — Mock room (typed): interviewer and separate grader, live counters, scorecard with verified quotes, re-drill queue, transcript import, grader evals, company plans, story rehearsal.
- F4 — Local voice: turn detection, speech-to-text and text-to-speech on the Mac, one long-running Claude process.
- F5 — Presentation rehearsal, step-gated system design, AI-assisted coding drill.
