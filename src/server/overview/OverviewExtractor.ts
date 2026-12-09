import { Context, Effect, Layer } from 'effect'
import { LanguageModel } from 'effect/ai'
import { LanguageModelError } from '#domain/Errors'
import { ProjectFacts, TimelineFacts } from '#domain/Overview'
import { type Discipline, MaterialGrouping } from '#domain/Quantities'

export interface PromptPage {
  readonly documentId: string
  readonly filename: string
  readonly page: number
  readonly text: string
}

const SOURCE_RULES = [
  'Use only the pages below. Each fact has a source: the document id and page number exactly as given in the page tag,',
  'and a quote of 4 to 25 words copied verbatim from that page (or from its file name) that states the fact. A fact you cannot quote does not go in.',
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

const MATERIALS_TASK = [
  'Below are the items of one discipline of a Swedish bill of quantities (mängdbeskrivning, AMA codes): id, AMA code',
  'and heading, item text, unit and quantity. First give the discipline a short English name (2 to 4 words) for a',
  'bidder. Then group the items into the building materials, components and work volumes a contractor prices and',
  'procures: e.g. excavation, fill and crushed rock by fraction, asphalt by type, kerbs, paving, pipes by material and',
  'dimension, manholes and wells, lighting columns, cables. Name each group in English (keep product types and',
  'dimensions as written, e.g. "Concrete pipes D300–D1000"), describe it in one short sentence, and list its item ids.',
  'An item belongs to at most one group. Leave out items that are not material or volume (inspections, documentation,',
  'maintenance visits). Only give item ids; never write quantities, they are added up from the items.',
].join(' ')

const itemsPrompt = (discipline: Discipline) =>
  [
    `Discipline: ${discipline.heading} (${discipline.filename})`,
    ...discipline.items.map(
      (item) =>
        `#${item.id} | ${item.code} ${item.heading} | ${item.text || '(no text)'} | ${item.quantity} ${item.unit}`,
    ),
  ].join('\n')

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
    materials(discipline: Discipline): Effect.Effect<MaterialGrouping, LanguageModelError>
  }
>()('ffu-analyzer-ts/server/overview/OverviewExtractor') {
  static readonly layer: Layer.Layer<OverviewExtractor, never, LanguageModel.LanguageModel> = Layer.effect(
    OverviewExtractor,
    Effect.gen(function* () {
      const model = yield* LanguageModel.LanguageModel
      const generate = <S extends typeof ProjectFacts | typeof TimelineFacts | typeof MaterialGrouping>(
        objectName: string,
        schema: S,
        system: string,
        user: string,
      ) =>
        model
          .generateObject({
            objectName,
            schema,
            prompt: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          })
          .pipe(
            Effect.map((response) => response.value),
            Effect.mapError((error) => new LanguageModelError({ message: error.message })),
            Effect.withSpan(`OverviewExtractor.${objectName}`),
          )
      return OverviewExtractor.of({
        project: (pages) => generate('project', ProjectFacts, `${PROJECT_TASK}\n\n${SOURCE_RULES}`, pagesPrompt(pages)),
        timeline: (pages) =>
          generate('timeline', TimelineFacts, `${TIMELINE_TASK}\n\n${SOURCE_RULES}`, pagesPrompt(pages)),
        materials: (discipline) => generate('materials', MaterialGrouping, MATERIALS_TASK, itemsPrompt(discipline)),
      })
    }),
  )
}
