/**
 * Processing of one uploaded file: extract pages → parse revision metadata →
 * chunk → embed → store. Runs as one Convex action per file (`convex/ingest.ts`).
 */

import { Cause, Context, Effect, Exit, Layer, Option } from 'effect'
import { chunkPages, normalizeText } from '#domain/Chunking'
import { describeAppError } from '#domain/Errors'
import { parseFilename } from '#domain/FfuDocument'
import { Embeddings } from '../ai/Embeddings.ts'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { type FileId, type IngestFile, IngestJobs } from './IngestJobs.ts'
import { PdfText } from './PdfText.ts'

export class Ingest extends Context.Service<
  Ingest,
  {
    /**
     * Process one queued file and record the outcome on it (done, or failed with a reason).
     * Never fails: per-file problems are data for the UI, not errors for the caller.
     */
    processFile(fileId: FileId): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/server/ingest/Ingest') {
  static readonly layer: Layer.Layer<Ingest, never, DocumentStore | PdfText | Embeddings | IngestJobs> = Layer.effect(
    Ingest,
    Effect.gen(function* () {
      const store = yield* DocumentStore
      const pdfText = yield* PdfText
      const embeddings = yield* Embeddings
      const jobs = yield* IngestJobs

      const pipeline = Effect.fn('Ingest.pipeline')(function* (file: IngestFile) {
        const bytes = yield* store.readUpload(file.upload)
        const pages = (yield* pdfText.extractPages({ filename: file.filename, bytes })).map(({ page, text }) => ({
          page,
          text: normalizeText(text),
        }))
        const chunks = chunkPages(pages)
        const vectors = yield* embeddings.embedAll(chunks.map((chunk) => chunk.text))
        return yield* store.save({
          jobId: file.jobId,
          file: file.upload,
          ref: parseFilename(file.filename),
          pages,
          chunks: chunks.map((chunk, i) => ({ ...chunk, embedding: vectors[i] ?? [] })),
        })
      })

      return Ingest.of({
        processFile: Effect.fn('Ingest.processFile')(function* (fileId) {
          const found = yield* jobs.findFile(fileId)
          if (Option.isNone(found)) return yield* Effect.logInfo(`Skipping ${fileId}: its job was replaced`)
          const file = found.value
          yield* Effect.annotateCurrentSpan({ filename: file.filename })
          yield* jobs.setStatus(fileId, { status: 'processing', error: null, documentId: null })

          // A saved document keeps its PDF for the viewer; otherwise the upload is no longer needed.
          const exit = yield* pipeline(file).pipe(
            Effect.onExit((exit) =>
              Exit.isSuccess(exit) && Option.isSome(exit.value) ? Effect.void : store.deleteUpload(file.upload),
            ),
            Effect.exit,
          )

          if (Exit.isSuccess(exit)) {
            if (Option.isNone(exit.value)) return yield* Effect.logInfo(`Discarded ${file.filename}: job replaced`)
            yield* Effect.logInfo(`Processed ${file.filename}`)
            return yield* jobs.setStatus(fileId, { status: 'done', error: null, documentId: exit.value.value })
          }
          const error = Cause.findErrorOption(exit.cause)
          if (Option.isNone(error)) yield* Effect.logError(`Processing ${file.filename} crashed`, exit.cause)
          yield* jobs.setStatus(fileId, {
            status: 'failed',
            error: Option.match(error, { onNone: () => 'Unexpected server error', onSome: describeAppError }),
            documentId: null,
          })
        }),
      })
    }),
  )
}
