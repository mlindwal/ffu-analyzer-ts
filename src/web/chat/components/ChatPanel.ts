/**
 * A persisted conversation about the FFU. The thread lives on the server: the
 * panel keeps only its id, watches its messages live, and shows the question
 * being answered until the stored copy arrives.
 */
import { Effect, Schema, Stream } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Subscription, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import type { ChatMessage } from '#domain/Chat'
import { type Citation, PageRef } from '#domain/Citations'
import { describeAppError } from '#domain/Errors'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'
import { LiveThreadMessages } from '../../queries/LiveThreadMessages.ts'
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

export const ChatPanelNoDeps = Html.component({
  name: 'ChatPanel',
  model: Schema.Struct({
    draft: Schema.String,
    threadId: Schema.NullOr(Schema.String),
    /** The question being answered, shown until the stored copy arrives. */
    asking: Schema.NullOr(Schema.String),
    /** Index into THINKING_PHRASES while asking. */
    thinkingStep: Schema.Number,
    error: Schema.NullOr(Schema.String),
  }),
  message: ChatPanelMessage,
  events: ChatPanelEvent,
  queries: {
    messages: {
      query: LiveThreadMessages,
      args: ({ model }) => (model.threadId === null ? undefined : { threadId: model.threadId }),
    },
  },
}).make({
  init: () => ({ draft: '', threadId: null, asking: null, thinkingStep: 0, error: null }),
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    SubmittedQuestion: ($) => {
      const question = $.model.draft.trim()
      if (question === '' || $.model.asking !== null) return $.model
      return $.evolve({ draft: '', error: null, asking: question, thinkingStep: 0 }).run(
        AskQuestion.make({ threadId: $.model.threadId, message: question }),
      )
    },
    // Same as typing the question and sending it.
    ClickedSuggestion: ($, { question }) =>
      $.model.asking !== null
        ? $.model
        : $.evolve({ draft: '', error: null, asking: question, thinkingStep: 0 }).run(
            AskQuestion.make({ threadId: $.model.threadId, message: question }),
          ),
    ClickedNewConversation: ($) => $.evolve({ threadId: null, error: null }),
    ClickedCitation: ($, { source }) => $.emit(ChatPanelEvent.OpenedCitation({ source })),
    TickedThinking: ($) => ($.model.asking === null ? $.model : $.evolve({ thinkingStep: (n) => n + 1 })),
    SucceededAsk: ($, { threadId }) => $.evolve({ threadId, asking: null }),
    // Put the question back so the user can retry it.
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
    const last = messages.at(-1)
    // The stored question shows up live before the answer; don't show it twice.
    const pendingQuestion =
      model.asking !== null && !(last?.role === 'user' && last.content === model.asking) ? model.asking : null
    return h.section.class('panel', 'chat').children(
      h.div.class('chat-header').children(
        h.h2.children('Questions'),
        model.threadId !== null &&
          h.button
            .attr('type', 'button')
            .class('secondary')
            .disabled(model.asking !== null)
            .on('click', ChatPanelMessage.ClickedNewConversation())
            .children('New conversation'),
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

export const ChatPanel = ChatPanelNoDeps.pipe(Component.provide([AskQuestion.layer, LiveThreadMessages.layer]))
