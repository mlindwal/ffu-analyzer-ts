/** Ingest job bookkeeping as seen from a Convex action (see `IngestQueries.ts` for the database side). */

import { Context, Effect, Layer, Option } from 'effect'
import type { IngestFileStatus } from '#domain/Document'
import { internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { ActionCtx } from '../convex/ConvexCtx.ts'
import { withWriteRetry } from '../convex/writeRetry.ts'
import type { JobId, StorageId } from '../documents/DocumentStore.ts'

export type FileId = Id<'ingestFiles'>

export interface IngestFile {
  readonly jobId: JobId
  readonly filename: string
  readonly upload: StorageId
}

export interface FileStatus {
  readonly status: IngestFileStatus
  readonly error: string | null
  readonly documentId: Id<'documents'> | null
}

export class IngestJobs extends Context.Service<
  IngestJobs,
  {
    /** None when the file is gone or its job was replaced. */
    findFile(fileId: FileId): Effect.Effect<Option.Option<IngestFile>>
    setStatus(fileId: FileId, status: FileStatus): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/server/ingest/IngestJobs') {
  static readonly layer: Layer.Layer<IngestJobs, never, ActionCtx> = Layer.effect(
    IngestJobs,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx
      return IngestJobs.of({
        findFile: (fileId) =>
          Effect.promise((): Promise<IngestFile | null> => ctx.runQuery(internal.ingestJobs.findFile, { fileId })).pipe(
            Effect.map(Option.fromNullishOr),
          ),
        setStatus: (fileId, status) =>
          withWriteRetry(
            (): Promise<null> => ctx.runMutation(internal.ingestJobs.setFileStatus, { fileId, ...status }),
          ).pipe(Effect.asVoid),
      })
    }),
  )

  /** In-memory jobs for tests; `IngestJobsMemory` exposes the files and their status history. */
  static readonly layerMemory = (
    files: ReadonlyArray<readonly [FileId, IngestFile]>,
  ): Layer.Layer<IngestJobs | IngestJobsMemory> =>
    Layer.effect(
      IngestJobs,
      Effect.gen(function* () {
        const memory = yield* IngestJobsMemory
        return IngestJobs.of({
          findFile: (fileId) => Effect.sync(() => Option.fromNullishOr(memory.files.get(fileId))),
          setStatus: (fileId, status) =>
            Effect.sync(() => {
              memory.history.push([fileId, status])
            }),
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(IngestJobsMemory, () => ({ files: new Map(files), history: [] }))))
}

export class IngestJobsMemory extends Context.Service<
  IngestJobsMemory,
  { readonly files: Map<FileId, IngestFile>; readonly history: Array<readonly [FileId, FileStatus]> }
>()('ffu-analyzer-ts/server/ingest/IngestJobs/IngestJobsMemory') {}
