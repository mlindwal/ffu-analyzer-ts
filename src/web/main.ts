/**
 * Browser entry: platform Layers only (Convex connection, HTTP client).
 * Components provide their own domain Layers.
 */
import { Effect, Layer } from 'effect'
import { FetchHttpClient } from 'effect/http'
import { BrowserHost } from 'effect/ui/html'
import { App } from './App.ts'
import { Convex } from './backend/Convex.ts'
import './styles.css'

// Layer.suspend reads `document` when the Layer is built, not at import time.
const Main = Layer.suspend(() => BrowserHost.mount(App, {}, document.getElementById('root') ?? document.body)).pipe(
  Layer.provide([Convex.layer(import.meta.env.VITE_CONVEX_URL), FetchHttpClient.layer]),
)

Layer.launch(Main).pipe(Effect.runFork)
