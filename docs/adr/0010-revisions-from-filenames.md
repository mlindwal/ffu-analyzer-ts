# 0010. Revision metadata from filenames; flag superseded documents, don't hide them

- Status: Accepted
- Date: 2026-12-05

## Context

An FFU ships several revisions of the same document (`10.1 … .pdf` and `10.1 … rev. 2025-05-13.pdf`) and change
memos (`KFU 1 Ändrings PM …`) that amend everything else. Answers must reflect the latest revision, yet questions
such as "what changed in 10.1?" need both versions. The package carries this information only in filenames.

## Decision

- `parseFilename` (`src/domain/FfuDocument.ts`) is total: every filename yields an `FfuDocumentRef` with a `kind`
  (`section`, `changeMemo`, `other`), a `code`, a `title` and a `revisedOn` date. Unknown shapes become `other`.
- Names are normalized to NFC. macOS hands out decomposed names ("a" + "¨"), which never compared equal to the same
  name produced elsewhere; an eval caught it.
- `revisionKey` groups revisions of one document; `latestRevisions` keeps the newest (original issue first, then by
  date). Every `DocumentSummary` and `SearchHit` carries `isLatest`, computed on read.
- Superseded documents stay searchable and readable. The system prompt marks them `SUPERSEDED`, points the model
  at change memos and tells it to prefer the latest revision and say when sources conflict. The document list
  puts change memos first and strikes superseded revisions through (`groupDocuments`).

## Consequences

- The model can compare revisions and cite both.
- Superseded revisions are not down-ranked in retrieval; that is a possible improvement to `fuseRankings`.
- `src/domain/FfuDocument.test.ts` holds table tests on the sample package's real filenames plus property tests.
