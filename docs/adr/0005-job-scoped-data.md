# 0005. All ingested data is scoped to an ingest job; the newest job wins

- Status: Accepted
- Date: 2026-12-05

## Context

Uploading a new FFU replaces the old one. That can happen while the old one is still being ingested by parallel
actions, or while someone is chatting about it. Deleting the old data in one mutation is impossible: about 700
chunks carrying ~12 KB of embedding each exceed what one mutation may read and write. A naive replacement would
show a mix of old and new documents, or let a slow action write old data into the new project.

## Decision

- Every ingested row (`documents`, `pages`, `chunks`, `ingestFiles`, `threads` and their `messages`) belongs to an
  `ingestJobs` row, directly or through its parent. The newest `ingestJobs` row is the current job
  (`currentJob` in `src/server/documents/DocumentQueries.ts`).
- Queries read only the current job. Starting a job therefore hides all older data in the same transaction.
- Writes for a replaced job are refused as data: `findFile` returns null, `createDocument` returns null,
  `addPages`/`addChunks` return false. `DocumentStore.save` then removes what it wrote and returns `None`.
- `cleanupStale` (`src/server/ingest/IngestQueries.ts`) deletes the oldest stale job's data in batches of
  `DELETE_BATCH` rows per mutation and reschedules itself until nothing stale is left: documents (chunks, then
  pages, then the row and its PDF), then threads and messages, then files and their uploads, then the job.
- A thread of a replaced job is gone for the user (`ThreadNotFound`): its citations would point at deleted
  documents.

## Consequences

- Replacement is atomic from the user's point of view and safe under concurrent ingestion.
- There is one project per deployment. Several projects side by side would add a project id next to the job id.
- Every new table that holds ingested data must be reachable from a job and deleted by `cleanupStaleBatch`.
- Tested in `src/server/ingest/Ingest.test.ts` (a replaced job discards its result).
