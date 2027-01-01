# Story Bank — Master STAR+R Stories

<!-- Example shape, ignored by every reader:
### [Theme] Story Title
**A (Action):** What you did.
-->

## Stories

### [Reliability] The queue that ate Tuesday
**Source:** Report #001 — Northwind Robotics — Senior Platform Engineer
**S (Situation):** A job queue at Lumen Parcel silently dropped one in two hundred delivery updates.
**T (Task):** I owned finding the loss and proving it was fixed before the holiday peak.
**A (Action):** I added a ledger that counted messages in and out, replayed a day of traffic and found an acknowledgement sent before the write.
**R (Result):** Dropped updates went from 0.5% to zero across 14 million messages in the peak month.
**Reflection:** I would put the ledger in on day one; we argued about theories for a week without a count.
**Best for questions about:** debugging, reliability, ownership
**Anchors:** 1 in 200 lost; ledger in and out; ack before write; 14 million clean; count first
**First line:** We were losing one delivery update in two hundred and nobody could say where.
**Last line:** Since then I count first and argue second.
**Do not claim:** that I designed the original queue

### [Leadership] Saying no to the rewrite
**Source:** Report #001 — Northwind Robotics — Senior Platform Engineer
**S (Situation):** Two senior engineers wanted to rewrite the routing service in a new language.
**T (Task):** As tech lead I had to decide and keep both engaged.
**A (Action):** I asked each to write the one page case against their own position, then ran a two week spike on the slowest endpoint.
**R (Result):** The spike cut latency by 60% without a rewrite and both engineers led the follow up.
**Reflection:** I should have framed it as an experiment from the start instead of a debate.
**Best for questions about:** conflict, leadership, influence

### [Delivery] Six weeks to a pilot
**Source:** Report #002 — Halcyon Health — Staff Engineer
**S (Situation):** A hospital pilot had a fixed date and an unfixed scope.
**T (Task):** I ran delivery for a team of four.
**A (Action):** I cut the scope to one ward, shipped every Friday to the actual nurses and dropped the two features they never opened.
**R (Result):** The pilot started on the agreed day and the ward kept using it afterwards.
**Reflection:** Real users on week one saved more time than any plan.
**Best for questions about:** ambiguity, prioritization, customer-focus

### [Failure] The migration I rolled back twice
**S (Situation):** I ran a database migration at Lumen Parcel that locked the orders table.
**T (Task):** Restore service and get the change out safely.
**R (Result):** Service was back in eleven minutes; the third attempt shipped with no downtime.

## Notes

| # | JD Requirement | STAR+R Story | S | T | A | R | Reflection |
|---|---|---|---|---|---|---|---|
| 1 | Mentoring | Growing two juniors | x | x | x | x | x |
