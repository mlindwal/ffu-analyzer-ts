import { Effect, Queue, Schema, Stream } from 'effect'
import { Mount } from 'effect/ui'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export class PdfRenderError extends Schema.TaggedError<PdfRenderError>()('PdfRenderError', {
  message: Schema.String,
}) {}

export type PdfPagesStatus = { readonly _tag: 'Shown' } | { readonly _tag: 'Failed'; readonly reason: string }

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

const MAX_PIXEL_RATIO = 3

type PdfJs = Effect.Success<typeof loadPdfJs>
type PdfDocument = Awaited<ReturnType<PdfJs['getDocument']>['promise']>

const openDocument = Effect.fn('PdfPages.open')(function* (pdfjs: PdfJs, url: string) {
  const loading = yield* Effect.acquireRelease(
    Effect.sync(() => pdfjs.getDocument({ url, verbosity: pdfjs.VerbosityLevel.ERRORS })),
    (task) => Effect.promise(() => task.destroy()),
  )
  return yield* Effect.tryPromise({ try: () => loading.promise, catch: failed('Could not open the PDF') })
})

const placeholder = (pageNumber: number, aspectRatio: string) => {
  const slot = document.createElement('div')
  slot.className = 'pdf-page'
  slot.dataset.page = `${pageNumber}`
  slot.style.aspectRatio = aspectRatio
  slot.setAttribute('aria-label', `Page ${pageNumber}`)
  return slot
}

const layOutPlaceholders = Effect.fn('PdfPages.layOut')(function* (node: HTMLElement, pdf: PdfDocument) {
  const first = yield* Effect.tryPromise({ try: () => pdf.getPage(1), catch: failed('Could not read the PDF') })
  const { width, height } = first.getViewport({ scale: 1 })
  return yield* Effect.acquireRelease(
    Effect.sync(() => {
      const placeholders = Array.from({ length: pdf.numPages }, (_, i) => placeholder(i + 1, `${width} / ${height}`))
      node.replaceChildren(...placeholders)
      return placeholders
    }),
    () => Effect.sync(() => node.replaceChildren()),
  )
})

const scrollToPage = (node: HTMLElement, slots: ReadonlyArray<HTMLElement>, page: number) =>
  Effect.sync(() => {
    const target = slots[Math.min(Math.max(page, 1), slots.length) - 1]
    if (target !== undefined) node.scrollTop = target.offsetTop - node.offsetTop
  })

const pagesComingIntoView = (node: HTMLElement, slots: ReadonlyArray<HTMLElement>, due: Queue.Queue<number>) =>
  Effect.acquireRelease(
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

const drawPage = Effect.fn('PdfPages.draw')(function* (pdf: PdfDocument, slot: HTMLElement, n: number) {
  const pdfPage = yield* Effect.tryPromise({ try: () => pdf.getPage(n), catch: failed(`Could not read page ${n}`) })
  const unscaled = pdfPage.getViewport({ scale: 1 })
  const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
  const viewport = pdfPage.getViewport({ scale: (slot.clientWidth / unscaled.width) * pixelRatio })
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

const showPages = Effect.fn('PdfPages.show')(function* (node: HTMLElement, url: string, page: number) {
  const pdf = yield* openDocument(yield* loadPdfJs, url)
  const slots = yield* layOutPlaceholders(node, pdf)
  yield* scrollToPage(node, slots, page)
  const due = yield* Queue.unbounded<number>()
  yield* pagesComingIntoView(node, slots, due)
  yield* Stream.fromQueue(due).pipe(
    Stream.runForEach((n) => {
      const slot = slots[n - 1]
      if (slot === undefined) return Effect.void
      return drawPage(pdf, slot, n).pipe(Effect.catch((error) => Effect.logWarning(error.message)))
    }),
    Effect.forkScoped,
  )
})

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
