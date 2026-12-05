/**
 * A persisted conversation about the FFU. The thread lives on the server: the
 * panel keeps only its id, watches its messages live, and shows the question
 * being answered until the stored copy arrives.
 */
import { Effect, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, UiSchema } from 'effect/ui'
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
  ClickedCitation: { source: PageRef },
  SucceededAsk: { threadId: Schema.String },
  /** `threadGone`: the thread's documents were replaced, so the next question starts a new one. */
  FailedAsk: { question: Schema.String, reason: Schema.String, threadGone: Schema.Boolean },
})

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
  init: () => ({ draft: '', threadId: null, asking: null, error: null }),
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    SubmittedQuestion: ($) => {
      const question = $.model.draft.trim()
      if (question === '' || $.model.asking !== null) return $.model
      return $.evolve({ draft: '', error: null, asking: question }).run(
        AskQuestion.make({ threadId: $.model.threadId, message: question }),
      )
    },
    ClickedNewConversation: ($) => $.evolve({ threadId: null, error: null }),
    ClickedCitation: ($, { source }) => $.emit(ChatPanelEvent.OpenedCitation({ source })),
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
            h.li.class('empty').children('Ask anything about the FFU documents. Answers cite the pages they rely on.'),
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
            h.li.key('pending-answer').class('turn', 'assistant', 'pending').children('Searching the documents…'),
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
