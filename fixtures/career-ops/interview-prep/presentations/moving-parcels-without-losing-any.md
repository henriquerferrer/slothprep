---
marp: true
theme: default
---

# Moving parcels without losing any

A take-home for Northwind Robotics

Note: Say who I am in one sentence.

---

## The problem

- Workers lost delivery updates when they restarted
- Customers saw parcels that never moved
- 0.5% of all updates were gone

---

## What I built

- A ledger that remembers every update it has seen
- Retries that are safe to repeat
- A daily report that compares both sides

<!-- Draw the ledger on the board. -->

---

## What changed

- Lost updates fell from 0.5% to zero
- 14 million messages in the first 3 months

---

## What I would do next

Move the report into the alerting, so nobody has to read it.
