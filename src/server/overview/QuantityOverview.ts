import { Effect } from 'effect'
import type { DocumentSummary } from '#domain/Document'
import type { LanguageModelError } from '#domain/Errors'
import { applyGrouping, groupDisciplines, type QuantityFacts } from '#domain/Quantities'
import { parseQuantityPages } from '#domain/QuantityItems'
import type { OverviewExtractor, PromptPage } from './OverviewExtractor.ts'

export interface SourceRead {
  readonly document: DocumentSummary
  readonly pages: ReadonlyArray<PromptPage>
}

const GROUPING_CONCURRENCY = 3

export const quantityOverview = (
  sources: ReadonlyArray<SourceRead>,
  extractor: OverviewExtractor['Service'],
): Effect.Effect<{ readonly facts: QuantityFacts; readonly dropped: number }, LanguageModelError> =>
  Effect.gen(function* () {
    const disciplines = groupDisciplines(
      sources.map(({ document, pages }) => ({
        documentId: document.id,
        filename: document.filename,
        code: document.code,
        title: document.title,
        parsed: parseQuantityPages(pages),
      })),
    )
    const grouped = yield* Effect.forEach(
      disciplines,
      (discipline) =>
        extractor.materials(discipline).pipe(Effect.map((grouping) => applyGrouping(discipline, grouping))),
      { concurrency: GROUPING_CONCURRENCY },
    )
    return {
      facts: { disciplines: grouped.map((g) => g.discipline) },
      dropped: grouped.reduce((total, g) => total + g.dropped, 0),
    }
  }).pipe(Effect.withSpan('QuantityOverview.quantityOverview'))
