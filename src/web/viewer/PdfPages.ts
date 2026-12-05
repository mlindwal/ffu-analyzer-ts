/**
 * Draws a PDF's pages with pdf.js, each as wide as the element, and scrolls to one page.
 *
 * For narrow screens: phone browsers show a PDF in a frame at its printed size (Safari) or
 * not at all (Android Chrome), so the page would need horizontal scrolling. Pages are laid out
 * at once (sized from the first page) and drawn when they come near the visible area, so a
 * long document opens as fast as a short one. pdf.js loads only when this first runs.
 */
import { Effect, Queue, Schema, Stream } from 'effect'
import { Mount } from 'effect/ui'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export class PdfRenderError extends Schema.TaggedError<PdfRenderError>()('PdfRenderError', {
  message: Schema.String,
}) {}

/** What the mount reports: the document is laid out, or it could not be shown. */
export type PdfPagesStatus = { readonly _tag: 'Shown' } | { readonly _tag: 'Failed'; readonly reason: string }

/** Pages this far outside the visible area are drawn ahead of time. */
const DRAW_AHEAD = '800px 0px'

const failed = (what: string) => (cause: unknown) =>
  new PdfRenderError({ message: `${what}: ${cause instanceof Error ? cause.message : String(cause)}` })

const loadPdfJs = Effect.tryPromise({
  try: () => import('pdfjs-dist'),
  catch: failed('Could not load the PDF renderer'),
}).pipe(
  Effect.tap((pdfjs) =>
    Effect.sync(() => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    }),
  ),
)

const showPages = Effect.fn('PdfPages.show')(function* (node: HTMLElement, url: string, page: number) {
  const pdfjs = yield* loadPdfJs
  // Destroying the loading task frees the document and its worker, even mid-load.
  const task = yield* Effect.acquireRelease(
    Effect.sync(() => pdfjs.getDocument({ url, verbosity: pdfjs.VerbosityLevel.ERRORS })),
    (task) => Effect.promise(() => task.destroy()),
  )
  const pdf = yield* Effect.tryPromise({ try: () => task.promise, catch: failed('Could not open the PDF') })
  const first = yield* Effect.tryPromise({ try: () => pdf.getPage(1), catch: failed('Could not read the PDF') })
  const { width, height } = first.getViewport({ scale: 1 })

  // One placeholder per page, with the first page's proportions until it is drawn.
  const slots = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const slots = Array.from({ length: pdf.numPages }, (_, i) => {
        const slot = document.createElement('div')
        slot.className = 'pdf-page'
        slot.dataset.page = `${i + 1}`
        slot.style.aspectRatio = `${width} / ${height}`
        slot.setAttribute('aria-label', `Page ${i + 1}`)
        return slot
      })
      node.replaceChildren(...slots)
      return slots
    }),
    () => Effect.sync(() => node.replaceChildren()),
  )
  const target = slots[Math.min(Math.max(page, 1), slots.length) - 1]
  yield* Effect.sync(() => {
    if (target !== undefined) node.scrollTop = target.offsetTop - node.offsetTop
  })

  // The observer only names pages; a fiber draws them, one at a time, while the element lives.
  const due = yield* Queue.unbounded<number>()
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue
            observer.unobserve(entry.target)
            Queue.offerUnsafe(due, Number(entry.target.dataset.page))
          }
        },
        { root: node, rootMargin: DRAW_AHEAD },
      )
      for (const slot of slots) observer.observe(slot)
      return observer
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  )

  const draw = Effect.fn('PdfPages.draw')(function* (n: number) {
    const slot = slots[n - 1]
    if (slot === undefined) return
    const pdfPage = yield* Effect.tryPromise({ try: () => pdf.getPage(n), catch: failed(`Could not read page ${n}`) })
    const unscaled = pdfPage.getViewport({ scale: 1 })
    // Sharp on high-density screens: draw at the device's pixel size, show at the slot's width.
    const viewport = pdfPage.getViewport({
      scale: (slot.clientWidth / unscaled.width) * Math.min(window.devicePixelRatio || 1, 3),
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    yield* Effect.tryPromise({
      try: () => pdfPage.render({ canvas, viewport }).promise,
      catch: failed(`Could not draw page ${n}`),
    })
    yield* Effect.sync(() => {
      slot.style.aspectRatio = `${unscaled.width} / ${unscaled.height}`
      slot.replaceChildren(canvas)
    })
  })

  yield* Stream.fromQueue(due).pipe(
    // One unreadable page leaves its placeholder blank; the others still draw.
    Stream.runForEach((n) => draw(n).pipe(Effect.catch((error) => Effect.logWarning(error.message)))),
    Effect.forkScoped,
  )
})

/** Shows `url` in the element, scrolled to `page`. Re-key the element to show another document or page. */
export const PdfPages = Mount.makeStream(
  'PdfPages',
  { args: { url: Schema.String, page: Schema.Number } },
  (node: HTMLElement, { url, page }) =>
    Stream.callback<PdfPagesStatus>(
      Effect.fnUntraced(function* (queue) {
        yield* showPages(node, url, page).pipe(
          Effect.as<PdfPagesStatus>({ _tag: 'Shown' }),
          Effect.catch((error) => Effect.succeed<PdfPagesStatus>({ _tag: 'Failed', reason: error.message })),
          Effect.tap((status) => Effect.sync(() => Queue.offerUnsafe(queue, status))),
        )
      }),
    ),
)
