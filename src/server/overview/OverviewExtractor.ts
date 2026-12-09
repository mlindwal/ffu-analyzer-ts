import { Context, Effect, Layer } from 'effect'
import { LanguageModel } from 'effect/ai'
import { LanguageModelError } from '#domain/Errors'
import { ProjectFacts, TimelineFacts } from '#domain/Overview'

export interface PromptPage {
  readonly documentId: string
  readonly filename: string
  readonly page: number
  readonly text: string
}

const SOURCE_RULES = [
  'Use only the pages below. Each fact has a source: the document id and page number exactly as given in the page tag,',
  'and a quote of 4 to 25 words copied verbatim from that page that states the fact. A fact you cannot quote does not go in.',
  'Change memos (Ändrings-PM, KFU) amend earlier documents: when a memo changes a fact, use the memo, cite it, and set changedBy',
  'to its name (e.g. "KFU 2"). Use null, or leave a list empty, when the pages do not state something. Never guess.',
  'Write labels and descriptions in English; copy names, places, dates and amounts as written.',
].join(' ')

const PROJECT_TASK = [
  'Describe the project of this Swedish construction tender package (förfrågningsunderlag):',
  'its name, a one-sentence description of the works, the client (beställare), the contract form (entreprenadform, e.g. AB 04)',
  'and the payment form (ersättningsform). List every site the works involve: the main area (main), deposit or storage',
  'areas such as upplag (deposit), access roads and areas others must reach (access), and other places (other).',
].join(' ')

const TIMELINE_TASK = [
  'List the milestones of this Swedish construction tender package (förfrågningsunderlag) that a bidder plans around:',
  'the deadline for questions, the bid deadline, bid validity, start of works, partial deadlines (deltider), completion,',
  'final inspection (slutbesiktning) and the warranty period. Give date as YYYY-MM-DD, or YYYY-MM when only a month is',
  'stated, otherwise null; "when" is the rule in at most 12 words, in Swedish as the documents state it (e.g. "senast 2025-08", "120 dagar från sista',
  'anbudsdag", "senast sex dagar före anbudstidens utgång"). Prefer a rule the documents state over a reference to another',
  'system, and mention that reference in "when" too. Give one entry per kind, except partial deadlines.',
  'Also list, as kind other, at most 8 deliverables with a deadline tied to the contract start, the start meeting or the',
  'final inspection (plans, securities, documentation). Leave out routines: meeting cadence, working hours, notice periods',
  'for single tasks, invoicing rules and appeal periods.',
].join(' ')

export const pagesPrompt = (pages: ReadonlyArray<PromptPage>): string =>
  pages
    .map(
      (page) =>
        `<page document="${page.documentId}" file="${page.filename}" page="${page.page}">\n${page.text}\n</page>`,
    )
    .join('\n\n')

export class OverviewExtractor extends Context.Service<
  OverviewExtractor,
  {
    project(pages: ReadonlyArray<PromptPage>): Effect.Effect<ProjectFacts, LanguageModelError>
    timeline(pages: ReadonlyArray<PromptPage>): Effect.Effect<TimelineFacts, LanguageModelError>
  }
>()('ffu-analyzer-ts/server/overview/OverviewExtractor') {
  static readonly layer: Layer.Layer<OverviewExtractor, never, LanguageModel.LanguageModel> = Layer.effect(
    OverviewExtractor,
    Effect.gen(function* () {
      const model = yield* LanguageModel.LanguageModel
      const extract = <S extends typeof ProjectFacts | typeof TimelineFacts>(
        objectName: string,
        task: string,
        schema: S,
        pages: ReadonlyArray<PromptPage>,
      ) =>
        model
          .generateObject({
            objectName,
            schema,
            prompt: [
              { role: 'system', content: `${task}\n\n${SOURCE_RULES}` },
              { role: 'user', content: pagesPrompt(pages) },
            ],
          })
          .pipe(
            Effect.map((response) => response.value),
            Effect.mapError((error) => new LanguageModelError({ message: error.message })),
            Effect.withSpan(`OverviewExtractor.${objectName}`, { attributes: { pages: pages.length } }),
          )
      return OverviewExtractor.of({
        project: (pages) => extract('project', PROJECT_TASK, ProjectFacts, pages),
        timeline: (pages) => extract('timeline', TIMELINE_TASK, TimelineFacts, pages),
      })
    }),
  )
}
