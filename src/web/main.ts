/**
 * Browser entry: platform Layers only (Convex connection, HTTP client).
 * Components provide their own domain Layers.
 */
import { Effect, Layer } from 'effect'
import { FetchHttpClient } from 'effect/http'
import { BrowserHost } from 'effect/ui/html'
import { App } from './App.ts'
import { Convex } from './backend/Convex.ts'
import type { SourceFile } from './ingest/components/IngestPanel.ts'
import './styles.css'

// Vite serves the PDFs unzipped into data/ and gives us their URLs; the app uploads them to Convex.
const bundled = import.meta.glob<string>('../../data/**/*.pdf', { query: '?url', import: 'default', eager: true })
const files: ReadonlyArray<SourceFile> = Object.entries(bundled)
  .map(([path, url]) => ({ filename: path.split('/').pop() ?? path, url }))
  .sort((a, b) => a.filename.localeCompare(b.filename, 'sv'))

// Layer.suspend reads `document` when the Layer is built, not at import time.
const Main = Layer.suspend(() =>
  BrowserHost.mount(App, { files }, document.getElementById('root') ?? document.body),
).pipe(Layer.provide([Convex.layer(import.meta.env.VITE_CONVEX_URL), FetchHttpClient.layer]))

Layer.launch(Main).pipe(Effect.runFork)
