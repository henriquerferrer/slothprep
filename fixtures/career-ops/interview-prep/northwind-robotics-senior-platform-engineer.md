# Interview Intel: Northwind Robotics — Senior Platform Engineer

**URL:** https://example.com/jobs/northwind-platform
**Legitimacy:** High confidence
**Report:** [001](../reports/001-northwind-robotics-2026-12-01.md)
**Researched:** 2026-12-10
**Sources:** 6 Glassdoor reviews, 1 Blind posts, 2 other
**Audiences covered:** recruiter-screen, hiring-manager, peer-tech

## Process Overview
- **Rounds:** 3 rounds, ~21 days end-to-end
- **Format:** recruiter screen → technical phone screen → hiring manager
- **Difficulty:** 3.4/5 (Glassdoor avg, 6 reviews)
- **Known quirks:** coding task grows in levels on one codebase

## Audience Map
- **Round 1** (recruiter screen, 30 min) → `recruiter-screen`
- **Round 2** (technical phone screen, 60 min) → `peer-tech`
- **Round 3** (hiring manager call, 45 min) → `hiring-manager`

### Round 1: Recruiter screen — audience: `recruiter-screen`
- **Duration:** 30 min
- **Conducted by:** recruiter
- **What they evaluate:** motivation and logistics
- **Reported questions:**
  - Why Northwind? — [source: Glassdoor (2026-09)]
- **How to prepare:** one clear reason tied to the fleet product

### Round 2: Technical phone screen — audience: `peer-tech`
- **Duration:** 60 min
- **Conducted by:** peer
- **What they evaluate:** incremental design in code
- **Reported questions:**
  - Build a small in-memory store, then extend it three times. — [source: Glassdoor (2026-08)]
  - How would you find a message that a queue lost? — [inferred from JD]
- **How to prepare:** drill multi-level tasks against the clock

### Round 3: Hiring manager — audience: `hiring-manager`
- **Duration:** 45 min
- **Conducted by:** manager
- **What they evaluate:** ownership and judgement
- **Reported questions:**
  - Tell me about a time you disagreed with your team. — [source: Blind (2026-07)]

## Technical Prep Checklist
- [ ] Idempotent consumers — why: "job post names at-least-once delivery"
- [x] Time-to-live and snapshots in a key-value store — why: "asked in 3/6 recent reviews"
- [ ] Robot fleet telemetry at scale — why: "their blog covers it monthly"

## Company Signals (per audience)

### To the recruiter / HR screen
- **What to volunteer**: start date and location
