/**
 * Answers questions about the processed FFU with a tool-calling loop.
 *
 * The model finds evidence with `search_documents` (hybrid retrieval over
 * chunks) and reads around it with `read_pages`. It cites pages as
 * `[[documentId:page]]`; `resolveCitations` keeps only pages that a tool
 * actually returned in this conversation, so every source shown to the user
 * was seen by the model.
 */

import { Context, Effect, Layer, Option, Ref, Schema } from 'effect'
import { Chat, LanguageModel, type Prompt, Tool, Toolkit } from 'effect/ai'
import type { ChatTurn } from '#domain/Chat'
import { PageText } from '#domain/Chunking'
import { type CitedAnswer, citationMarker, pageKey, resolveCitations } from '#domain/Citations'
import type { DocumentSummary } from '#domain/Document'
import { DocumentNotFound, EmbeddingError, LanguageModelError, ToolStepLimitExceeded } from '#domain/Errors'
import { SearchHit } from '#domain/Retrieval'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { Retriever } from '../retrieval/Retriever.ts'

export const MAX_TOOL_STEPS = 10
/** Pages returned by one `read_pages` call; keeps one tool result well inside the context window. */
export const MAX_PAGES_PER_READ = 6

const SearchResults = Schema.Struct({ results: Schema.Array(SearchHit) })

const PagesRead = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  pageCount: Schema.Number,
  pages: Schema.Array(PageText),
})

const SearchDocuments = Tool.make('search_documents', {
  description:
    'Search all FFU documents for passages relevant to a query. Returns the best matching passages with their ' +
    'document id, filename, page and whether the document is the latest revision. Search several times with ' +
    'different wording (Swedish terms, AMA/BSAB codes, section names) when the first results are thin.',
  parameters: Schema.Struct({
    query: Schema.String.annotate({ description: 'What to look for, in Swedish when possible.' }),
  }),
  success: SearchResults,
  failure: EmbeddingError,
  failureMode: 'return',
})

const ReadPages = Tool.make('read_pages', {
  description: `Read consecutive pages of one document (at most ${MAX_PAGES_PER_READ} per call), e.g. to see the context around a search hit or a table that continues on the next page.`,
  parameters: Schema.Struct({
    document_id: Schema.String.annotate({ description: 'A document id from the document list or a search result.' }),
    first_page: Schema.Int.annotate({ description: 'First page to read, 1-based.' }),
    last_page: Schema.Int.annotate({ description: 'Last page to read, inclusive.' }),
  }),
  success: PagesRead,
  // "Not found" goes back to the model as the tool result, so it can recover instead of the answer failing.
  failure: DocumentNotFound,
  failureMode: 'return',
})

export const FfuToolkit = Toolkit.make(SearchDocuments, ReadPages)

const FfuToolkitLayer = FfuToolkit.toLayer(
  Effect.gen(function* () {
    const store = yield* DocumentStore
    const retriever = yield* Retriever
    return FfuToolkit.of({
      search_documents: ({ query }) => retriever.search(query).pipe(Effect.map((results) => ({ results }))),
      read_pages: ({ document_id, first_page, last_page }) => {
        const first = Math.max(1, first_page)
        const last = Math.min(Math.max(first, last_page), first + MAX_PAGES_PER_READ - 1)
        return store
          .readPages({ documentId: document_id, first, last })
          .pipe(Effect.map((read) => ({ documentId: document_id, ...read })))
      },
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

/** Every page a tool returned in this conversation, keyed by `pageKey`, valued by filename. */
export const seenPages = (prompt: Prompt.Prompt): Map<string, string> => {
  const seen = new Map<string, string>()
  for (const message of prompt.content) {
    if (message.role !== 'tool') continue
    for (const part of message.content) {
      if (part.type !== 'tool-result' || part.isFailure) continue
      if (part.name === 'search_documents') {
        for (const hit of Option.match(decodeSearch(part.result), { onNone: () => [], onSome: (r) => r.results })) {
          seen.set(pageKey(hit.documentId, hit.page), hit.filename)
        }
      } else if (part.name === 'read_pages') {
        Option.map(decodePages(part.result), (read) => {
          for (const page of read.pages) seen.set(pageKey(read.documentId, page.page), read.filename)
        })
      }
    }
  }
  return seen
}

export class ChatAgent extends Context.Service<
  ChatAgent,
  {
    answer(input: {
      readonly message: string
      readonly history: ReadonlyArray<ChatTurn>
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
            function* ({ message, history }) {
              const documents = yield* store.list
              const session = yield* Chat.fromPrompt([
                { role: 'system', content: systemPrompt(documents) },
                ...history,
                { role: 'user', content: message },
              ])
              for (let step = 1; step <= MAX_TOOL_STEPS; step++) {
                const response = yield* session.generateText({ prompt: [], toolkit })
                yield* Effect.annotateCurrentSpan({ steps: step })
                if (response.toolCalls.length > 0) continue
                const answer = resolveCitations(response.text, seenPages(yield* Ref.get(session.history)))
                if (answer.dropped > 0) yield* Effect.logWarning(`Dropped ${answer.dropped} unverifiable citation(s)`)
                return { text: answer.text, citations: answer.citations }
              }
              return yield* new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS })
            },
            Effect.provideService(LanguageModel.LanguageModel, model),
            Effect.catchTag('AiError', (error) => Effect.fail(new LanguageModelError({ message: error.message }))),
          ),
        })
      }),
    ).pipe(Layer.provide(FfuToolkitLayer))
}
