# 0019. The document list is grouped by number and titled by the AF's own list

- Status: Accepted
- Date: 2026-12-09

## Context

Tender documents are numbered by group: `09.1` is the first document of group 9, `13.10` the tenth of group 13. The
sidebar listed every code on its own ("13.10 Vägled. …"), so 20 appendices read as 20 unrelated items and the groups
had no names. What each number means is not fixed: the numbering follows the package, and this one skips 4, 5, 7, 8
and 11. The AF says it in AFB.32 "Förteckning över förfrågningsunderlag": "10. Ej prissatt mängdförteckning",
"13. Övriga handlingar".

## Decision

- Group the list by the number before the first dot, and name each document by the rest ("10. Vägled. …").
  Revisions of one document stay together, the superseded ones indented under the current one.
- Take each group's title from the current AF's list (`parseGroupTitles`), read by a query over the stored pages.
  It needs no ingest or schema change, and follows a reissued AF.
- No built-in table of titles: a group the AF does not name is headed by its number alone ("06") rather than by
  a guess.

## Consequences

- Headings are the package's own words, in Swedish, like the documents.
- A package whose AF lists its documents differently (another heading, no numbered groups) shows numbers only until
  the parser learns its form. Tests cover this package's AF.
- The AF also lists documents by name (13.21 "Dispens stenmurar och rösen"), which could later place a file without a
  code, such as "Eka 3-3 3-6 Dispens odlingsröse.pdf", in its group.
