# 0006. Server-side ingestion, one action per file, with write retries

- Status: Accepted
- Date: 2026-12-05

## Context

An FFU is 20–40 PDFs and hundreds of pages. Processing in the browser stops when the tab closes and exposes the
API key's work to the client. One action for the whole package would hit Convex's action time limit, and one bad
file would abort everything (a bug in the original app). Parallel actions writing embeddings exceed a deployment's
write rate, and Convex rejects instead of queueing; OpenAI rate-limits embedding requests too.

## Decision

- The browser only uploads PDFs to Convex storage and calls `ingestJobs.start`. `startJob` inserts the job and one
  `ingestFiles` row per file, and schedules one `ingest.processFile` action per file.
- `Ingest.processFile` runs extract → normalize → chunk → embed → save for one file and records the outcome on its
  row: `done`, or `failed` with a reason from `describeAppError`. It never fails; a crash is logged and recorded as
  failed.
- The upload is deleted unless a saved document took ownership of it (the viewer shows the original PDF).
- Writes go through small batches (`PAGE_BATCH`, `CHUNK_BATCH` in `src/server/documents/DocumentStore.ts`).
- Mutations called from actions go through `withWriteRetry` (`src/server/convex/writeRetry.ts`): write-rate
  rejections are retried with capped, jittered exponential backoff for about a minute; any other rejection stays a
  defect.
- Embedding requests (`src/server/ai/Embeddings.ts`) send `EMBEDDING_BATCH` texts each, at most two at a time, and
  retry only retryable errors, with capped, jittered exponential backoff, at most five times.

## Consequences

- Files are processed in parallel, progress is plain data the UI watches live, and processing survives a closed tab.
- A broken PDF costs only its own file.
- Throughput is bounded by the write rate and the embedding rate limits; the retries trade speed for completion.
- Tested in `src/server/ingest/Ingest.test.ts`, `src/server/convex/writeRetry.test.ts` and
  `src/server/ai/Embeddings.test.ts`, with retries driven by `TestClock`.
