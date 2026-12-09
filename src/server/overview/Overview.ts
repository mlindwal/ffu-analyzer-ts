import { Cause, Context, Effect, Exit, Layer, Option, Schema } from 'effect'
import { pageKey } from '#domain/Citations'
import type { DocumentSummary } from '#domain/Document'
import { type OverviewSection, sectionSources } from '#domain/DocumentRoles'
import { type AppError, describeAppError } from '#domain/Errors'
import { type PageText, ProjectFacts, TimelineFacts, verifyProject, verifyTimeline } from '#domain/Overview'
import { QuantityFacts } from '#domain/Quantities'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { OverviewExtractor } from './OverviewExtractor.ts'
import { OverviewSections, type SectionOutcome, type SectionRun } from './OverviewSections.ts'
import { quantityOverview, type SourceRead } from './QuantityOverview.ts'

const encodeProject = Schema.encodeSync(Schema.fromJsonString(ProjectFacts))
const encodeTimeline = Schema.encodeSync(Schema.fromJsonString(TimelineFacts))
const encodeQuantities = Schema.encodeSync(Schema.fromJsonString(QuantityFacts))

const PAGE_READ_CONCURRENCY = 4

const readSectionSources = Effect.fn('Overview.readSources')(function* (
  store: DocumentStore['Service'],
  section: OverviewSection,
) {
  const sources = sectionSources(section, yield* store.list)
  const read = (document: DocumentSummary, first: number, last: number) =>
    store
      .readPages({ documentId: document.id, first, last })
      .pipe(
        Effect.map(({ pages }) =>
          pages.map((page) => ({ documentId: document.id, filename: document.filename, ...page })),
        ),
      )
  return yield* Effect.forEach(
    sources,
    ({ document, first, last, previous }) =>
      Effect.all({
        pages: read(document, first, last),
        previous:
          previous === null
            ? Effect.succeed(null)
            : read(previous, 1, previous.pageCount).pipe(Effect.map((pages) => ({ document: previous, pages }))),
      }).pipe(Effect.map(({ pages, previous: earlier }): SourceRead => ({ document, pages, previous: earlier }))),
    { concurrency: PAGE_READ_CONCURRENCY },
  )
})

export class Overview extends Context.Service<
  Overview,
  {
    generate(run: SectionRun): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/server/overview/Overview') {
  static readonly layer: Layer.Layer<Overview, never, DocumentStore | OverviewExtractor | OverviewSections> =
    Layer.effect(
      Overview,
      Effect.gen(function* () {
        const store = yield* DocumentStore
        const extractor = yield* OverviewExtractor
        const sections = yield* OverviewSections

        const readSources = (section: OverviewSection) => readSectionSources(store, section)

        const produce = Effect.fn('Overview.produce')(function* (section: OverviewSection) {
          const sources = yield* readSources(section)
          if (section === 'quantities') {
            const { facts, dropped } = yield* quantityOverview(sources, extractor)
            return { content: encodeQuantities(facts), dropped }
          }
          const pages = sources.flatMap((source) => source.pages)
          const texts = new Map(
            pages.map((page): [string, PageText] => [
              pageKey(page.documentId, page.page),
              { filename: page.filename, text: page.text },
            ]),
          )
          if (section === 'project') {
            const verified = verifyProject(yield* extractor.project(pages), texts)
            return { content: encodeProject(verified.facts), dropped: verified.dropped }
          }
          const verified = verifyTimeline(yield* extractor.timeline(pages), texts)
          return { content: encodeTimeline(verified.facts), dropped: verified.dropped }
        })

        const outcomeOf = (exit: Exit.Exit<{ content: string; dropped: number }, AppError>): SectionOutcome =>
          Exit.isSuccess(exit)
            ? { status: 'done', ...exit.value }
            : {
                status: 'failed',
                error: Option.match(Cause.findErrorOption(exit.cause), {
                  onNone: () => 'Unexpected server error',
                  onSome: describeAppError,
                }),
              }

        return Overview.of({
          generate: Effect.fn('Overview.generate')(function* (run) {
            yield* Effect.annotateCurrentSpan({ section: run.section })
            if (!(yield* sections.begin(run))) return yield* Effect.logInfo(`Skipping ${run.section}: superseded`)
            const exit = yield* Effect.exit(produce(run.section))
            if (Exit.isFailure(exit) && Option.isNone(Cause.findErrorOption(exit.cause))) {
              yield* Effect.logError(`Overview section ${run.section} crashed`, exit.cause)
            }
            const outcome = outcomeOf(exit)
            if (outcome.status === 'done' && outcome.dropped > 0) {
              yield* Effect.logWarning(`Dropped ${outcome.dropped} unverifiable fact(s) from ${run.section}`)
            }
            yield* sections.finish(run, outcome)
          }),
        })
      }),
    )
}
