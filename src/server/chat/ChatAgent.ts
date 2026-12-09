import { Context, Effect, Layer, Option, Ref, Schema, Stream } from 'effect'
import { Chat, LanguageModel, type Prompt, type Response, Tool, Toolkit } from 'effect/ai'
import type { AnswerDraft, ChatTurn } from '#domain/Chat'
import { PageText } from '#domain/Chunking'
import { type CitedAnswer, citationMarker, pageKey, resolveCitations, resolvePartialCitations } from '#domain/Citations'
import type { DocumentSummary } from '#domain/Document'
import { DocumentNotFound, EmbeddingError, LanguageModelError, ToolStepLimitExceeded } from '#domain/Errors'
import { SearchHit } from '#domain/Retrieval'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { Retriever } from '../retrieval/Retriever.ts'

export const MAX_TOOL_STEPS = 10
export const MAX_PAGES_PER_READ = 6

const SearchResults = Schema.Struct({ results: Schema.Array(SearchHit) })

const PagesRead = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  pageCount: Schema.Number,
  pages: Schema.Array(PageText),
})

const SearchParams = Schema.Struct({
  query: Schema.String.annotate({ description: 'What to look for, in Swedish when possible.' }),
})

const ReadParams = Schema.Struct({
  document_id: Schema.String.annotate({ description: 'A document id from the document list or a search result.' }),
  first_page: Schema.Int.annotate({ description: 'First page to read, 1-based.' }),
  last_page: Schema.Int.annotate({ description: 'Last page to read, inclusive.' }),
})

const SearchDocuments = Tool.make('search_documents', {
  description:
    'Search all FFU documents for passages relevant to a query. Returns the best matching passages with their ' +
    'document id, filename, page and whether the document is the latest revision. Search several times with ' +
    'different wording (Swedish terms, AMA/BSAB codes, section names) when the first results are thin.',
  parameters: SearchParams,
  success: SearchResults,
  failure: EmbeddingError,
  failureMode: 'return',
})

const ReadPages = Tool.make('read_pages', {
  description: `Read consecutive pages of one document (at most ${MAX_PAGES_PER_READ} per call), e.g. to see the context around a search hit or a table that continues on the next page.`,
  parameters: ReadParams,
  success: PagesRead,
  failure: DocumentNotFound,
  failureMode: 'return',
})

export const FfuToolkit = Toolkit.make(SearchDocuments, ReadPages)

const boundedPages = (firstPage: number, lastPage: number) => {
  const first = Math.max(1, firstPage)
  return { first, last: Math.min(Math.max(first, lastPage), first + MAX_PAGES_PER_READ - 1) }
}

const FfuToolkitLayer = FfuToolkit.toLayer(
  Effect.gen(function* () {
    const store = yield* DocumentStore
    const retriever = yield* Retriever
    return FfuToolkit.of({
      search_documents: ({ query }) => retriever.search(query).pipe(Effect.map((results) => ({ results }))),
      read_pages: ({ document_id, first_page, last_page }) =>
        store
          .readPages({ documentId: document_id, ...boundedPages(first_page, last_page) })
          .pipe(Effect.map((read) => ({ documentId: document_id, ...read }))),
    })
  }),
)

const describeDocument = (doc: DocumentSummary): string =>
  [
    `${doc.id}: ${doc.filename}`,
    ` (${doc.pageCount} pages`,
    doc.revisedOn === null ? '' : `, revised ${doc.revisedOn}`,
    doc.isLatest ? '' : ', SUPERSEDED by a newer revision',
    ')',
  ].join('')

export const systemPrompt = (documents: ReadonlyArray<DocumentSummary>): string =>
  [
    'You are an analyst of a Swedish construction tender package (förfrågningsunderlag, FFU) helping a contractor prepare a bid.',
    'Answer only from the documents. Find evidence with search_documents and read_pages before answering; never rely on memory.',
    `After every factual claim, cite the page it comes from as [[<document id>:<page>]], e.g. ${citationMarker(documents[0]?.id ?? 'k57abc', 3)}. Only cite pages a tool returned to you.`,
    'Change memos (Ändrings-PM, KFU) amend earlier documents: check them when a requirement may have changed, and prefer the latest revision over superseded ones. Say so when sources conflict.',
    'Search results are short excerpts that can stop mid-section. Before stating a date, amount or requirement, and before saying the documents lack something, read the full page(s) with read_pages.',
    'If the documents do not answer the question, say that plainly instead of guessing.',
    'Answer in the language of the question, concisely, with lists where they help.',
    '',
    'Documents (id: filename):',
    ...documents.map(describeDocument),
  ].join('\n')

const decodeSearch = Schema.decodeUnknownOption(SearchResults)
const decodePages = Schema.decodeUnknownOption(PagesRead)

type SeenPage = readonly [key: string, filename: string]

export const pagesInResult = (name: string, result: unknown): ReadonlyArray<SeenPage> => {
  if (name === 'search_documents') {
    return Option.match(decodeSearch(result), {
      onNone: () => [],
      onSome: ({ results }) => results.map((hit): SeenPage => [pageKey(hit.documentId, hit.page), hit.filename]),
    })
  }
  if (name === 'read_pages') {
    return Option.match(decodePages(result), {
      onNone: () => [],
      onSome: (read) => read.pages.map((page): SeenPage => [pageKey(read.documentId, page.page), read.filename]),
    })
  }
  return []
}

export const seenPages = (prompt: Prompt.Prompt): Map<string, string> =>
  new Map(
    prompt.content.flatMap((message) =>
      message.role === 'tool'
        ? message.content.flatMap((part) =>
            part.type === 'tool-result' && !part.isFailure ? pagesInResult(part.name, part.result) : [],
          )
        : [],
    ),
  )

export type ReportProgress = (draft: AnswerDraft) => Effect.Effect<void>

type FfuStreamPart = Response.StreamPart<Toolkit.Tools<typeof FfuToolkit>, 'opaque'>

interface Run {
  text: string
  activity: string | null
  readonly seen: Map<string, string>
  roundCalledTools: boolean
  lastRoundCalledTools: boolean
  rounds: number
}

const newRun = (): Run => ({
  text: '',
  activity: null,
  seen: new Map(),
  roundCalledTools: false,
  lastRoundCalledTools: false,
  rounds: 0,
})

const pageSpan = (first: number, last: number) => (first === last ? `page ${first}` : `pages ${first}–${last}`)

const decodeSearchParams = Schema.decodeUnknownOption(SearchParams)
const decodeReadParams = Schema.decodeUnknownOption(ReadParams)

const describeRead = (params: typeof ReadParams.Type, documents: ReadonlyArray<DocumentSummary>) => {
  const { first, last } = boundedPages(params.first_page, params.last_page)
  const filename = documents.find((doc) => doc.id === params.document_id)?.filename ?? 'a document'
  return `Reading ${filename}, ${pageSpan(first, last)}`
}

export const describeToolCall = (name: string, params: unknown, documents: ReadonlyArray<DocumentSummary>): string =>
  Option.getOrElse(
    name === 'search_documents'
      ? Option.map(decodeSearchParams(params), ({ query }) => `Searching for “${query}”`)
      : Option.map(decodeReadParams(params), (read) => describeRead(read, documents)),
    () => 'Searching the documents',
  )

const finishRound = (run: Run) => {
  run.rounds += 1
  run.lastRoundCalledTools = run.roundCalledTools
  if (run.roundCalledTools) run.text = ''
  run.roundCalledTools = false
}

const followPart = (run: Run, part: FfuStreamPart, documents: ReadonlyArray<DocumentSummary>): boolean => {
  switch (part.type) {
    case 'text-delta':
      run.text += part.delta
      run.activity = null
      return true
    case 'tool-call':
      run.text = ''
      run.activity = describeToolCall(part.name, part.params, documents)
      run.roundCalledTools = true
      return true
    case 'tool-result':
      if (!part.isFailure)
        for (const [key, filename] of pagesInResult(part.name, part.result)) run.seen.set(key, filename)
      return false
    case 'finish':
      finishRound(run)
      return false
    default:
      return false
  }
}

const draftOf = (run: Run): AnswerDraft => ({ ...resolvePartialCitations(run.text, run.seen), activity: run.activity })

export class ChatAgent extends Context.Service<
  ChatAgent,
  {
    answer(input: {
      readonly message: string
      readonly history: ReadonlyArray<ChatTurn>
      readonly onProgress?: ReportProgress
    }): Effect.Effect<CitedAnswer, LanguageModelError | ToolStepLimitExceeded>
  }
>()('ffu-analyzer-ts/server/chat/ChatAgent') {
  static readonly layer: Layer.Layer<ChatAgent, never, DocumentStore | Retriever | LanguageModel.LanguageModel> =
    Layer.effect(
      ChatAgent,
      Effect.gen(function* () {
        const store = yield* DocumentStore
        const model = yield* LanguageModel.LanguageModel
        const toolkit = yield* FfuToolkit

        return ChatAgent.of({
          answer: Effect.fn('ChatAgent.answer')(
            function* ({ message, history, onProgress = () => Effect.void }) {
              const documents = yield* store.list
              const session = yield* Chat.fromPrompt([
                { role: 'system', content: systemPrompt(documents) },
                ...history,
                { role: 'user', content: message },
              ])
              const run = newRun()
              yield* session
                .streamText({ prompt: [], toolkit, maxSteps: MAX_TOOL_STEPS })
                .pipe(
                  Stream.runForEach((part) =>
                    followPart(run, part, documents) ? onProgress(draftOf(run)) : Effect.void,
                  ),
                )
              yield* Effect.annotateCurrentSpan({ steps: run.rounds })
              if (run.lastRoundCalledTools) return yield* new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS })
              const answer = resolveCitations(run.text, seenPages(yield* Ref.get(session.history)))
              if (answer.dropped > 0) yield* Effect.logWarning(`Dropped ${answer.dropped} unverifiable citation(s)`)
              return { text: answer.text, citations: answer.citations }
            },
            Effect.provideService(LanguageModel.LanguageModel, model),
            Effect.catchTag('AiError', (error) => Effect.fail(new LanguageModelError({ message: error.message }))),
          ),
        })
      }),
    ).pipe(Layer.provide(FfuToolkitLayer))
}
