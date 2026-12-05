/**
 * A persisted conversation about the FFU. The thread lives on the server: the
 * panel keeps only its id, watches its messages live, and shows the question
 * being answered until the stored copy arrives.
 *
 * This browser's earlier conversations about the current project are listed
 * under History and the last one reopens after a reload (`ConversationHistory`).
 * A new project empties that history.
 */
import { DateTime, Effect, Option, Schema, Stream } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Subscription, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import type { ChatMessage } from '#domain/Chat'
import { type Citation, PageRef } from '#domain/Citations'
import { describeAppError } from '#domain/Errors'
import { HistoryChange, type SavedConversations, savedFor } from '#domain/SavedConversations'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'
import { LiveIngestProgress } from '../../queries/LiveIngestProgress.ts'
import { LiveSavedConversations } from '../../queries/LiveSavedConversations.ts'
import { LiveThreadMessages } from '../../queries/LiveThreadMessages.ts'
import { ConversationHistory } from '../ConversationHistory.ts'
import { AnswerView, SourceList } from './AnswerView.ts'

export const ChatPanelMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: Schema.String },
  SubmittedQuestion: {},
  ClickedNewConversation: {},
  ClickedSuggestion: { question: Schema.String },
  ClickedCitation: { source: PageRef },
  /** Time to show the next loading phrase while an answer is on its way. */
  TickedThinking: {},
  SucceededAsk: { threadId: Schema.String },
  /** The open thread's stored messages changed. */
  LoadedMessages: {},
  ToggledHistory: {},
  ClickedSavedConversation: { threadId: Schema.String },
  /** The current project (ingest job) is known, or was replaced. */
  LoadedProject: { jobId: Schema.NullOr(Schema.String) },
  LoadedSavedConversations: {},
  /** `threadGone`: the thread's documents were replaced, so the next question starts a new one. */
  FailedAsk: { question: Schema.String, reason: Schema.String, threadGone: Schema.Boolean },
})

/** Shown in turn while the agent works; the first says what is actually happening. */
export const THINKING_PHRASES = [
  'Searching the documents',
  'Nailing down the details',
  'Checking the blueprints',
  'Hammering away',
  'Measuring twice',
  'Reading the fine print',
  "Don't want to screw this up",
  'Cross-checking the change memos',
  'Leveling the foundations',
] as const

/** Starting points for a first visit, answerable from any FFU. */
export const SUGGESTED_QUESTIONS = [
  'När ska entreprenaden vara färdigställd?',
  'Vilka viten gäller vid försening?',
  'Vad ändrades i ändrings-PM:en?',
] as const

const THINKING_INTERVAL = '2400 millis'

export const ChatPanelEvent = UiSchema.TaggedEnum({
  /** The user wants to see a cited page. */
  OpenedCitation: { source: PageRef },
})

/** Asks one question in a thread (null starts one). One at a time per panel. */
export class AskQuestion extends Command.Service<AskQuestion>()('ffu-analyzer-ts/web/chat/components/AskQuestion', {
  args: { threadId: Schema.NullOr(Schema.String), message: Schema.String },
  success: ChatPanelMessage,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ threadId, message }) =>
        convex.action(api.chat.ask, { threadId, message }).pipe(
          Effect.match({
            onSuccess: (id) => ChatPanelMessage.SucceededAsk({ threadId: id }),
            onFailure: (error) =>
              ChatPanelMessage.FailedAsk({
                question: message,
                reason: describeAppError(error),
                threadGone: error._tag === 'ThreadNotFound',
              }),
          }),
        )
    }),
  )
}

/** Saves a change to this browser's conversation history. */
export class RecordHistory extends Command.Service<RecordHistory>()(
  'ffu-analyzer-ts/web/chat/components/RecordHistory',
  { args: { change: HistoryChange }, mode: 'queue' },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const history = yield* ConversationHistory
      return ({ change }) => history.record(change)
    }),
  )
}

interface PanelState {
  readonly threadId: string | null
  readonly jobId: string | null
  readonly restored: boolean
}

/**
 * After a reload, reopen the conversation that was open, once both the project and the
 * saved history are known (`saved` is undefined until loaded). Asking first wins.
 */
const restoreActive = <S extends PanelState>(state: S, saved: SavedConversations | null | undefined): S =>
  state.restored || state.jobId === null || saved === undefined
    ? state
    : { ...state, restored: true, threadId: state.threadId ?? savedFor(saved, state.jobId).active }

/**
 * Whether the thread already holds the answer to `question`. A thread that is gone (null) holds
 * nothing more to wait for.
 */
const answerStored = (messages: ReadonlyArray<ChatMessage> | null | undefined, question: string | null) => {
  if (messages === undefined) return false
  if (messages === null || question === null) return true
  const [asked, answer] = messages.slice(-2)
  return asked?.role === 'user' && asked.content === question && answer?.role === 'assistant'
}

const startedLabel = (startedAt: number) =>
  DateTime.formatLocal(DateTime.makeUnsafe(startedAt), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export const ChatPanelNoDeps = Html.component({
  name: 'ChatPanel',
  model: Schema.Struct({
    draft: Schema.String,
    threadId: Schema.NullOr(Schema.String),
    /** The question being answered, shown until the stored copy arrives. */
    asking: Schema.NullOr(Schema.String),
    /** The server answered `asking`; it stays shown until the stored answer arrives (no blank list in between). */
    answered: Schema.Boolean,
    /** Index into THINKING_PHRASES while asking. */
    thinkingStep: Schema.Number,
    error: Schema.NullOr(Schema.String),
    /** The current project (ingest job); null until known. */
    jobId: Schema.NullOr(Schema.String),
    /** Whether the reopen-after-reload step is done (or no longer wanted). */
    restored: Schema.Boolean,
    historyOpen: Schema.Boolean,
  }),
  message: ChatPanelMessage,
  events: ChatPanelEvent,
  queries: {
    messages: {
      query: LiveThreadMessages,
      args: ({ model }) => (model.threadId === null ? undefined : { threadId: model.threadId }),
      onChange: (result) => (AsyncResult.isSuccess(result) ? ChatPanelMessage.LoadedMessages() : undefined),
    },
    project: {
      query: LiveIngestProgress,
      args: () => ({}),
      onChange: (result) =>
        Option.match(AsyncResult.value(result), {
          onNone: () => undefined,
          onSome: (progress) => ChatPanelMessage.LoadedProject({ jobId: progress?.jobId ?? null }),
        }),
    },
    saved: {
      query: LiveSavedConversations,
      args: () => ({}),
      onChange: (result) => (AsyncResult.isSuccess(result) ? ChatPanelMessage.LoadedSavedConversations() : undefined),
    },
  },
}).make({
  init: () => ({
    draft: '',
    threadId: null,
    asking: null,
    answered: false,
    thinkingStep: 0,
    error: null,
    jobId: null,
    restored: false,
    historyOpen: false,
  }),
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    SubmittedQuestion: ($) => {
      const question = $.model.draft.trim()
      if (question === '' || $.model.asking !== null) return $.model
      return $.evolve({
        draft: '',
        error: null,
        asking: question,
        thinkingStep: 0,
        restored: true,
        historyOpen: false,
      }).run(AskQuestion.make({ threadId: $.model.threadId, message: question }))
    },
    // Same as typing the question and sending it.
    ClickedSuggestion: ($, { question }) =>
      $.model.asking !== null
        ? $.model
        : $.evolve({
            draft: '',
            error: null,
            asking: question,
            thinkingStep: 0,
            restored: true,
            historyOpen: false,
          }).run(AskQuestion.make({ threadId: $.model.threadId, message: question })),
    ClickedNewConversation: ($) => {
      const next = $.evolve({ threadId: null, error: null, restored: true, historyOpen: false })
      return $.model.jobId === null
        ? next
        : next.run(
            RecordHistory.make({ change: HistoryChange.cases.Selected.make({ jobId: $.model.jobId, threadId: null }) }),
          )
    },
    ToggledHistory: ($) => $.evolve({ historyOpen: (open) => !open }),
    ClickedSavedConversation: ($, { threadId }) => {
      if ($.model.asking !== null || $.model.jobId === null) return $.model
      return $.evolve({ threadId, error: null, restored: true, historyOpen: false }).run(
        RecordHistory.make({ change: HistoryChange.cases.Selected.make({ jobId: $.model.jobId, threadId }) }),
      )
    },
    LoadedProject: ($, { jobId }) => {
      if (jobId === $.model.jobId) return $.model
      // A replaced project took its conversations with it.
      const replaced = $.model.jobId !== null
      const next = $.evolve(
        restoreActive(
          {
            ...$.model,
            jobId,
            threadId: replaced ? null : $.model.threadId,
            historyOpen: replaced ? false : $.model.historyOpen,
          },
          Option.getOrUndefined(AsyncResult.value($.queries.saved)),
        ),
      )
      return jobId === null
        ? next
        : next.run(RecordHistory.make({ change: HistoryChange.cases.ProjectChanged.make({ jobId }) }))
    },
    LoadedSavedConversations: ($) =>
      $.model.restored
        ? $.model
        : $.evolve(restoreActive($.model, Option.getOrUndefined(AsyncResult.value($.queries.saved)))),
    ClickedCitation: ($, { source }) => $.emit(ChatPanelEvent.OpenedCitation({ source })),
    TickedThinking: ($) => ($.model.asking === null ? $.model : $.evolve({ thinkingStep: (n) => n + 1 })),
    SucceededAsk: ($, { threadId }) => {
      const { jobId, asking } = $.model
      // Same thread: the stored answer may already be here. A new thread's messages are still loading.
      const stored =
        threadId === $.model.threadId &&
        answerStored(Option.getOrUndefined(AsyncResult.value($.queries.messages)), asking)
      const next = $.evolve(stored ? { threadId, asking: null, answered: false } : { threadId, answered: true })
      return $.model.threadId === null && jobId !== null && asking !== null
        ? next.run(RecordHistory.make({ change: HistoryChange.cases.Started.make({ jobId, threadId, title: asking }) }))
        : next
    },
    LoadedMessages: ($) =>
      $.model.answered && answerStored(Option.getOrUndefined(AsyncResult.value($.queries.messages)), $.model.asking)
        ? $.evolve({ asking: null, answered: false })
        : $.model,
    FailedAsk: ($, { question, reason, threadGone }) =>
      $.evolve({
        draft: question,
        error: reason,
        asking: null,
        threadId: (threadId) => (threadGone ? null : threadId),
      }),
  },
  subscriptions: ({ model }) =>
    model.asking === null
      ? []
      : [
          Subscription.make(
            'thinking',
            // `tick` emits at once; the first phrase should stay up for a full interval.
            Stream.tick(THINKING_INTERVAL).pipe(
              Stream.drop(1),
              Stream.map(() => ChatPanelMessage.TickedThinking()),
            ),
          ),
        ],
  view: (h, model) => {
    const onCite = ({ documentId, filename, page }: Citation) =>
      ChatPanelMessage.ClickedCitation({ source: { documentId, filename, page } })
    const messages: ReadonlyArray<ChatMessage> = AsyncResult.match(h.queries.messages, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => value ?? [],
    })
    const conversations = AsyncResult.match(h.queries.saved, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => (model.jobId === null ? [] : savedFor(value, model.jobId).conversations),
    })
    // A saved conversation goes by its title; one that is just starting, by its first question.
    const title =
      conversations.find((c) => c.threadId === model.threadId && model.threadId !== null)?.title ??
      messages.find((m) => m.role === 'user')?.content ??
      model.asking
    const last = messages.at(-1)
    // The stored question shows up live before the answer; don't show it twice.
    const pendingQuestion =
      model.asking !== null && !(last?.role === 'user' && last.content === model.asking) ? model.asking : null
    return h.section.class('panel', 'chat').children(
      h.div.class('chat-header').children(
        title === null
          ? h.h2.children('Conversation')
          : h.h2.class('conversation-title').attr('title', title).children(title),
        h.div.class('chat-actions').children(
          conversations.length > 0 &&
            h.button
              .attr('type', 'button')
              .class('secondary')
              .attr('aria-expanded', model.historyOpen ? 'true' : 'false')
              .attr('aria-controls', 'conversation-history')
              .on('click', ChatPanelMessage.ToggledHistory())
              .children(`History (${conversations.length})`),
          model.threadId !== null &&
            h.button
              .attr('type', 'button')
              .class('secondary')
              .disabled(model.asking !== null)
              .on('click', ChatPanelMessage.ClickedNewConversation())
              .attr('aria-label', 'New conversation')
              // "New" on a narrow screen (styles.css), so the conversation's title keeps some room.
              .children('New', h.span.class('wide-only').children(' conversation')),
        ),
        model.historyOpen &&
          conversations.length > 0 &&
          h.nav
            .class('history')
            .attr('id', 'conversation-history')
            .attr('aria-label', 'Earlier conversations')
            .children(
              h.p.class('history-note').children('Saved in this browser only. Starting a new project clears them.'),
              h.ul.children(
                ...conversations.map((c) =>
                  h.li.key(c.threadId).children(
                    h.button
                      .attr('type', 'button')
                      .class('conversation', c.threadId === model.threadId ? 'current' : 'other')
                      .attr('aria-current', c.threadId === model.threadId ? 'true' : 'false')
                      .disabled(model.asking !== null)
                      .on('click', ChatPanelMessage.ClickedSavedConversation({ threadId: c.threadId }))
                      .children(
                        h.span.class('title').children(c.title),
                        h.span.class('when').children(startedLabel(c.startedAt)),
                      ),
                  ),
                ),
              ),
            ),
      ),
      h.ol
        .class('turns')
        .attr('aria-live', 'polite')
        .children(
          messages.length === 0 &&
            model.asking === null &&
            h.li
              .class('empty')
              .children(
                h.p.class('empty-title').children('Ask anything about the tender documents'),
                h.p.children('Every answer cites the pages it relies on. Click a citation to open the PDF there.'),
                h.div
                  .class('suggestions')
                  .children(
                    ...SUGGESTED_QUESTIONS.map((question) =>
                      h.button
                        .key(question)
                        .attr('type', 'button')
                        .class('suggestion')
                        .on('click', ChatPanelMessage.ClickedSuggestion({ question }))
                        .children(question),
                    ),
                  ),
              ),
          ...messages.map((m) =>
            h.li
              .key(m.id)
              .class('turn', m.role)
              .children(
                m.role === 'assistant'
                  ? AnswerView(h, { markdown: m.content, citations: m.citations, onCite })
                  : h.div.class('content').children(m.content),
                SourceList(h, { citations: m.citations, onCite }),
              ),
          ),
          pendingQuestion !== null &&
            h.li
              .key('pending-question')
              .class('turn', 'user')
              .children(h.div.class('content').children(pendingQuestion)),
          model.asking !== null &&
            h.li
              .key('pending-answer')
              .class('turn', 'assistant', 'pending')
              .children(
                h.span.class('visually-hidden').children('Searching the documents…'),
                h.span
                  .key(`phrase-${model.thinkingStep}`)
                  .class('thinking')
                  .attr('aria-hidden', 'true')
                  .children(`${THINKING_PHRASES[model.thinkingStep % THINKING_PHRASES.length]}…`),
              ),
        ),
      model.error !== null && h.p.class('error').attr('role', 'alert').children(model.error),
      h.form
        .class('ask')
        .on('submit', ChatPanelMessage.SubmittedQuestion())
        .children(
          h.input
            .attr('aria-label', 'Question')
            .attr('placeholder', 'Ask about the FFU documents')
            .value(model.draft)
            .disabled(model.asking !== null)
            .on('input', ({ value }) => ChatPanelMessage.UpdatedDraft({ draft: value })),
          h.button
            .attr('type', 'submit')
            .disabled(model.asking !== null || model.draft.trim() === '')
            .children('Send'),
        ),
    )
  },
})

/** Needs `ConversationHistory`, provided once for the app in `main.ts`. */
export const ChatPanel = ChatPanelNoDeps.pipe(
  Component.provide([
    AskQuestion.layer,
    RecordHistory.layer,
    LiveThreadMessages.layer,
    LiveIngestProgress.layer,
    LiveSavedConversations.layer,
  ]),
)
