# 0017. Quantities are parsed from the lists, grouped by the model by item id, and added up by code

- Status: Accepted
- Date: 2026-12-09

## Context

A bidder wants the building materials and volumes of a tender at a glance: how many metres of which pipe, how much
asphalt, how many lighting columns, per discipline. They are in the quantity lists (10.x mängdbeskrivningar), 127
plus 12 pages here with about 290 quantity lines under AMA codes. The overview's other sections ask the model to read
pages and quote facts ([ADR 0016](0016-project-overview-from-verified-extraction.md)). That does not suit this one:
the answer is an aggregate over hundreds of lines, a model asked to read 127 pages and add up quantities will miss
lines and miscount, and a quote cannot verify a sum.

## Decision

- **Parse the lists without a model** (`parseQuantityPages`, `src/domain/QuantityItems.ts`). A quantity line ends in
  a unit and an amount, optionally after an R/O column and before a price; it belongs to the nearest AMA code
  heading above it. Units are a fixed list, so prose that ends in a number ("minst 10", "PN 10") is not an item.
  Wrapped labels of electrical lists are joined.
- **Disciplines come from the document**: the single-letter AMA chapter headings it prints ("C TERRASSERING, …"),
  else the whole document is one discipline (`groupDisciplines`). Items are numbered across documents.
- **The model groups; the code counts.** Per discipline, the model gets the parsed items (id, code, heading, text,
  quantity, unit), names the discipline in English and groups items into materials by **item id only**
  (`MaterialGrouping`). `applyGrouping` ignores unknown ids and ids already used, and adds up each material's items
  per unit (`totalsOf`). No quantity on the page comes from the model.
- Every item keeps its page, so every material opens its items and every item opens its page.
- It is a third overview section (`quantities`) with the same storage, status and regeneration. It is shown in
  its own Quantities tab: some 75 materials and 290 items would bury the project and timeline, and the tab has room
  for filters and a revision diff later. The overview keeps a summary of disciplines that links into it.

## Consequences

- Totals are exact sums of the lines the material names. Mixed units stay apart ("62 ton + 73 075 m²"); nothing is
  converted.
- Grouping granularity varies between runs (luminaires as one material or split by product); the sums are the same,
  and the golden checks (`evals/overview.ts`) add up matching materials per unit for that reason.
- The parser is tied to how these lists are laid out. `npm run eval:overview` counts the parsed items per document
  (255 and 34 here) to catch a regression on the real package; a list from another producer may need a new line
  shape.
- Nothing compares revisions yet: the superseded 10.1 is not read. A diff of items between revisions (what KFU 1
  changed) is a natural next step, done by code on the parsed items.
- Items that are not material (inspections, documentation, training) stay listed under their discipline.
