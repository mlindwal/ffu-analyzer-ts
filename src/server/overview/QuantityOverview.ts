import { Effect } from 'effect'
import type { DocumentSummary } from '#domain/Document'
import type { LanguageModelError } from '#domain/Errors'
import { applyGrouping, groupDisciplines, type QuantityFacts } from '#domain/Quantities'
import { diffRevisions, type RevisionChanges, type RevisionDocument } from '#domain/QuantityChanges'
import { type ParsedQuantities, parseQuantityPages } from '#domain/QuantityItems'
import type { OverviewExtractor, PromptPage } from './OverviewExtractor.ts'

export interface DocumentPages {
  readonly document: DocumentSummary
  readonly pages: ReadonlyArray<PromptPage>
}

export interface SourceRead extends DocumentPages {
  readonly previous: DocumentPages | null
}

const revisionDocument = (document: DocumentSummary): RevisionDocument => ({
  documentId: document.id,
  filename: document.filename,
  revisedOn: document.revisedOn,
})

const revisionChanges = (source: SourceRead, parsed: ParsedQuantities): Array<RevisionChanges> =>
  source.previous === null
    ? []
    : [
        diffRevisions(
          { document: revisionDocument(source.previous.document), parsed: parseQuantityPages(source.previous.pages) },
          { document: revisionDocument(source.document), parsed },
        ),
      ]

const GROUPING_CONCURRENCY = 3

export const quantityOverview = (
  sources: ReadonlyArray<SourceRead>,
  extractor: OverviewExtractor['Service'],
): Effect.Effect<{ readonly facts: QuantityFacts; readonly dropped: number }, LanguageModelError> =>
  Effect.gen(function* () {
    const parsed = sources.map((source) => ({ source, parsed: parseQuantityPages(source.pages) }))
    const disciplines = groupDisciplines(
      parsed.map(({ source: { document }, parsed: quantities }) => ({
        documentId: document.id,
        filename: document.filename,
        code: document.code,
        title: document.title,
        parsed: quantities,
      })),
    )
    const grouped = yield* Effect.forEach(
      disciplines,
      (discipline) =>
        extractor.materials(discipline).pipe(Effect.map((grouping) => applyGrouping(discipline, grouping))),
      { concurrency: GROUPING_CONCURRENCY },
    )
    return {
      facts: {
        disciplines: grouped.map((g) => g.discipline),
        revisions: parsed.flatMap(({ source, parsed: quantities }) => revisionChanges(source, quantities)),
      },
      dropped: grouped.reduce((total, g) => total + g.dropped, 0),
    }
  }).pipe(Effect.withSpan('QuantityOverview.quantityOverview'))
