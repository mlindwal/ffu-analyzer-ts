import { Effect, Option, Schema, Stream } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Subscription } from 'effect/ui'
import { Html } from 'effect/ui/html'
import type { ThreadView } from '#domain/Chat'
import { describeAppError } from '#domain/Errors'
import { HistoryChange, type SavedConversations, savedFor } from '#domain/SavedConversations'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'
import { LiveIngestProgress } from '../../queries/LiveIngestProgress.ts'
import { LiveSavedConversations } from '../../queries/LiveSavedConversations.ts'
import { LiveThread } from '../../queries/LiveThread.ts'
import { ConversationHistory } from '../ConversationHistory.ts'
import { ChatPanelEvent, ChatPanelMessage } from './ChatPanelMessage.ts'
import { answerArrived, type ChatViewState, chatHeader, composer, turnList } from './ChatView.ts'

const THINKING_INTERVAL = '2400 millis'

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

export class StartThread extends Command.Service<StartThread>()('ffu-analyzer-ts/web/chat/components/StartThread', {
  args: { question: Schema.String },
  success: ChatPanelMessage,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ question }) =>
        convex.mutation(api.threads.start, {}).pipe(
          Effect.match({
            onSuccess: (threadId) => ChatPanelMessage.StartedThread({ threadId, question }),
            onFailure: (error) =>
              ChatPanelMessage.FailedAsk({ question, reason: describeAppError(error), threadGone: false }),
          }),
        )
    }),
  )
}

const askIn = (threadId: string | null, question: string) =>
  threadId === null ? StartThread.make({ question }) : AskQuestion.make({ threadId, message: question })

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

const restoreActive = <S extends PanelState>(state: S, saved: SavedConversations | null | undefined): S =>
  state.restored || state.jobId === null || saved === undefined
    ? state
    : { ...state, restored: true, threadId: state.threadId ?? savedFor(saved, state.jobId).active }

const answerStored = (thread: ThreadView | null | undefined, question: string | null) => {
  if (thread === undefined) return false
  if (thread === null || question === null) return true
  return answerArrived(thread.messages, question)
}

const askingModel = (question: string) => ({
  draft: '',
  error: null,
  asking: question,
  thinkingStep: 0,
  restored: true,
  historyOpen: false,
})

export const ChatPanelNoDeps = Html.component({
  name: 'ChatPanel',
  model: Schema.Struct({
    draft: Schema.String,
    threadId: Schema.NullOr(Schema.String),
    asking: Schema.NullOr(Schema.String),
    answered: Schema.Boolean,
    thinkingStep: Schema.Number,
    error: Schema.NullOr(Schema.String),
    jobId: Schema.NullOr(Schema.String),
    restored: Schema.Boolean,
    historyOpen: Schema.Boolean,
  }),
  message: ChatPanelMessage,
  events: ChatPanelEvent,
  queries: {
    thread: {
      query: LiveThread,
      args: ({ model }) => (model.threadId === null ? undefined : { threadId: model.threadId }),
      onChange: (result) => (AsyncResult.isSuccess(result) ? ChatPanelMessage.LoadedThread() : undefined),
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
      return $.evolve(askingModel(question)).run(askIn($.model.threadId, question))
    },
    ClickedSuggestion: ($, { question }) =>
      $.model.asking !== null ? $.model : $.evolve(askingModel(question)).run(askIn($.model.threadId, question)),
    StartedThread: ($, { threadId, question }) => {
      const { jobId } = $.model
      const next = $.evolve({ threadId })
      const ask = AskQuestion.make({ threadId, message: question })
      return jobId === null
        ? next.run(ask)
        : next.run(
            ask,
            RecordHistory.make({ change: HistoryChange.cases.Started.make({ jobId, threadId, title: question }) }),
          )
    },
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
      const stored =
        threadId === $.model.threadId &&
        answerStored(Option.getOrUndefined(AsyncResult.value($.queries.thread)), $.model.asking)
      return $.evolve(stored ? { threadId, asking: null, answered: false } : { threadId, answered: true })
    },
    LoadedThread: ($) =>
      $.model.answered && answerStored(Option.getOrUndefined(AsyncResult.value($.queries.thread)), $.model.asking)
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
            Stream.tick(THINKING_INTERVAL).pipe(
              Stream.drop(1),
              Stream.map(() => ChatPanelMessage.TickedThinking()),
            ),
          ),
        ],
  view: (h, model) => {
    const state: ChatViewState = {
      ...model,
      messages: AsyncResult.match(h.queries.thread, {
        onInitial: () => [],
        onFailure: () => [],
        onSuccess: ({ value }) => value?.messages ?? [],
      }),
      draft: AsyncResult.match(h.queries.thread, {
        onInitial: () => null,
        onFailure: () => null,
        onSuccess: ({ value }) => value?.draft ?? null,
      }),
      conversations: AsyncResult.match(h.queries.saved, {
        onInitial: () => [],
        onFailure: () => [],
        onSuccess: ({ value }) => (model.jobId === null ? [] : savedFor(value, model.jobId).conversations),
      }),
    }
    return h.section
      .class('panel', 'chat')
      .children(
        chatHeader(h, state),
        turnList(h, state),
        model.error !== null && h.p.class('error').attr('role', 'alert').children(model.error),
        composer(h, model.draft, model.asking !== null || state.draft !== null),
      )
  },
})

export const ChatPanel = ChatPanelNoDeps.pipe(
  Component.provide([
    AskQuestion.layer,
    StartThread.layer,
    RecordHistory.layer,
    LiveThread.layer,
    LiveIngestProgress.layer,
    LiveSavedConversations.layer,
  ]),
)
