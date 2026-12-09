# 0016. A project overview extracted per section from chosen documents, with every fact quoted

- Status: Accepted
- Date: 2026-12-09

## Context

A bidder's first questions about a new FFU are always the same: what is built and where, for whom, under which
contract, and by when. The chat answers them one at a time, but only when asked. The package is 28 files and 566
pages; the answers to those first questions sit in a few of them, above all the AF (administrative föreskrifter)
and the change memos that amend it. A summary the reader cannot check is worse than none in a tender: a wrong
date or contract form costs money.

## Decision

- **Documents get a role from their filename**, without a model (`documentRole`, `src/domain/DocumentRoles.ts`):
  administrative (the AF), quantities, drawing list, deviation, change memo, appendix, other. Each overview section
  reads the documents its role table names (`sectionSources`): both sections read the AF and the change memos in
  full; the project section also reads the first page of every other current document, which names its place or
  subject. Superseded revisions are never read.
- **One structured-output call per section** (`OverviewExtractor`, `LanguageModel.generateObject` with the section's
  Schema, `src/domain/Overview.ts`). Sections run as separate actions, so a slow or failed one does not hold up the
  other, and a section can be regenerated alone. The prompt holds the pages with their document id and page number,
  tells the model to apply change memos and mark them (`changedBy`), and allows null for anything not stated.
- **Every fact carries a source with a verbatim quote, and the server checks it** (`verifySource`): the quote must
  appear, after whitespace, case and dash normalisation, on the cited page among the pages the model was given.
  Facts that fail are dropped and counted (`dropped`, shown under the section). The filename comes from the store,
  never from the model.
- **Timeline milestones have fixed kinds** (`MilestoneKind`): questions deadline, bid deadline, bid validity, start,
  partial deadlines, completion, final inspection, warranty, plus a few deliverables tied to the start meeting or
  final inspection. `date` is ISO when the documents give one (blanked otherwise); `when` keeps the rule as written,
  since most tender deadlines are relative ("120 dagar från sista anbudsdag").
- **Stored per job and section** (`overviewSections`, content as JSON decoded through the Schema on read), with a
  status and a `run` number. The last file of an ingest job finishing starts both sections (`startWhenIngested`);
  the Overview tab can regenerate one or both, which also covers projects ingested before this existed. A section
  action whose run was superseded, or whose job is no longer current, does nothing.
- The model is the chat model (`OPENAI_MODEL`); each section is one call over at most ~70 pages.

## Consequences

- Every fact on the page links to the page it came from, and the hover shows the quote.
- A fact the model states but cannot quote is lost rather than shown. One project fact is dropped per run on the
  sample FFU; recall is measured by `npm run eval:overview` (11 golden facts, 11/11).
- Bid and question deadlines that the documents leave to the procurement system (Tendsign) show that reference,
  with no date.
- Quantities and disciplines (from the 10.x mängdbeskrivningar) are not covered yet: they need the 127-page
  quantity lists split by discipline and a different, aggregating section, which this design leaves room for as a
  new `OverviewSection` with its own sources and Schema.
- About 20–45 s per section on the sample FFU.
