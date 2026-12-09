# 0018. What a revision changed in the quantities is found by code, and its own marks are checked

- Status: Accepted
- Date: 2026-12-09

## Context

A tender package is revised while it is out: here KFU 1 reissued 10.1 Mark och VA (rev. 2025-05-13). A bidder who
priced the first edition has to know which quantities moved. The change memo does not say: it lists drawings and
"10.1 revised". The revision marks its changes itself (a revision letter in the margin, `A`, also printed in the
page header as `BET.`), but marks are made by hand: a mark can sit on the prose above a quantity, and one change in
this package carries no mark at all. Comparing two 127-page lists by reading them is what a bidder would do by hand,
slowly, and what a model would do unreliably.

## Decision

- **Diff the parsed items in code** (`diffRevisions`, `src/domain/QuantityChanges.ts`). Both revisions go through
  the same parser ([ADR 0017](0017-quantities-parsed-grouped-by-the-model-counted-by-code.md)); items pair by AMA
  code, text and unit, in order when one code repeats a text. An item whose quantity differs is changed, an unpaired
  one added or removed. No model is involved.
- **Totals per code, over all its items**, not only the changed ones, so a quantity moved between lines reads as
  what it is: "Fall A 21 000 → 24 900, Fall B 5 110 → 1 210, total unchanged".
- **Revision marks are stripped before matching and kept as a check.** The parser reads the revision letter from the
  page header and strips marks up to that letter from line starts (a discipline heading such as "B RIVNING" is never
  a mark). A code whose block carries a mark of this revision counts as marked; a change in a code without one is
  flagged: the revision changed something it did not say.
- **A marked line with an amount but no unit** is kept apart (`UnitlessLine`) and takes the unit of the same item,
  else of its code, in the previous revision, flagged as assumed. 10.1 rev. A merged two lines into "Fall A 18 924"
  with an empty unit column; without this the diff would report 18 924 m³ as removed.
- The previous revision is the newest superseded document with the same code (`previousRevision`); the diff is
  stored with the quantities section and shown in the Quantities tab as a closed warning notice (counts and what to
  check) above the materials; opened, each change has chips to both revisions.

## Consequences

- On the sample package: 20 changed quantities in 11 codes. One split (DCK.252, 2 320 m³ into Fall A and B) is not
  marked in the document, and one line lacks its unit. Both are things to ask the client about before the bid.
- A reworded item reads as removed plus added under its code; the code total shows whether the amount moved.
- Text changes without a quantity (new requirements in prose, struck-through paragraphs) are not reported. The marks
  point at them, but describing them would need a model and quotes; this decision covers quantities only.
- Unitless lines are only read in marked lines, so prose ending in a number is not mistaken for one. They do not
  enter the materials, whose items need a unit of their own.
