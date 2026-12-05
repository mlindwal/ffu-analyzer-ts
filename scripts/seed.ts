/**
 * Upload every PDF under data/ to a Convex deployment and start an ingest job,
 * exactly as the browser's file picker does. Processing then runs on the server.
 *
 *   npm run seed                 # uses VITE_CONVEX_URL from .env.local
 *   npm run seed -- 13.1 KFU     # only files whose name contains one of the arguments
 *   CONVEX_URL=https://… npm run seed
 */
import { readdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { ConvexHttpClient } from 'convex/browser'
import { Config, Effect, Schema } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { api } from '../convex/_generated/api.js'
import type { Id } from '../convex/_generated/dataModel.js'

const DATA_DIR = 'data'
const UPLOAD_CONCURRENCY = 6
const UploadResponse = Schema.Struct({ storageId: Schema.String })

const findPdfs = (dir: string): Effect.Effect<ReadonlyArray<string>> =>
  Effect.promise(() => readdir(dir, { recursive: true })).pipe(
    Effect.map((entries) =>
      entries
        .filter((entry) => entry.toLowerCase().endsWith('.pdf'))
        .map((entry) => join(dir, entry))
        .sort((a, b) => a.localeCompare(b, 'sv', { numeric: true })),
    ),
  )

const seed = Effect.gen(function* () {
  const url = yield* Config.String('CONVEX_URL').pipe(Config.orElse(() => Config.String('VITE_CONVEX_URL')))
  const convex = new ConvexHttpClient(url)
  const http = HttpClient.filterStatusOk(yield* HttpClient.HttpClient)

  const upload = Effect.fn('seed.upload')(function* (path: string) {
    const bytes = yield* Effect.promise(() => readFile(path))
    const uploadUrl = yield* Effect.promise(() => convex.mutation(api.documents.generateUploadUrl, {}))
    const { storageId } = yield* http
      .execute(HttpClientRequest.post(uploadUrl).pipe(HttpClientRequest.bodyUint8Array(bytes, 'application/pdf')))
      .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(UploadResponse)))
    yield* Effect.logInfo(`Uploaded ${basename(path)}`)
    return { filename: basename(path), upload: storageId as Id<'_storage'> }
  })

  const filters = process.argv.slice(2)
  const pdfs = (yield* findPdfs(DATA_DIR)).filter(
    (path) => filters.length === 0 || filters.some((filter) => basename(path).includes(filter)),
  )
  if (pdfs.length === 0) return yield* Effect.logWarning(`No PDFs under ${DATA_DIR}/`)
  const files = yield* Effect.forEach(pdfs, upload, { concurrency: UPLOAD_CONCURRENCY })
  const jobId = yield* Effect.promise(() => convex.mutation(api.ingestJobs.start, { files }))
  yield* Effect.logInfo(`Started ingest job ${jobId} for ${files.length} files; follow progress in the app.`)
})

seed.pipe(Effect.provide(FetchHttpClient.layer), Effect.runPromise)
