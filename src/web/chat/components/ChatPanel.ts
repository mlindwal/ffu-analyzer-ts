import { Effect, Schema } from 'effect'
import { Command, Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { ChatTurn } from '#domain/Chat'
import { describeAppError } from '#domain/Errors'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'

export const ChatPanelMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: Schema.String },
  SubmittedQuestion: {},
  SucceededAsk: { answer: Schema.String },
  FailedAsk: { question: Schema.String, reason: Schema.String },
})

/** Asks the backend one question with the conversation so far. One at a time per panel. */
export class AskQuestion extends Command.Service<AskQuestion>()('ffu-analyzer-ts/web/chat/components/AskQuestion', {
  args: { message: Schema.String, history: Schema.Array(ChatTurn) },
  success: ChatPanelMessage,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ message, history }) =>
        convex.action(api.chat.ask, { message, history: [...history] }).pipe(
          Effect.match({
            onSuccess: (answer) => ChatPanelMessage.SucceededAsk({ answer }),
            onFailure: (error) => ChatPanelMessage.FailedAsk({ question: message, reason: describeAppError(error) }),
          }),
        )
    }),
  )
}

export const ChatPanelNoDeps = Html.component({
  name: 'ChatPanel',
  model: Schema.Struct({
    draft: Schema.String,
    turns: Schema.Array(ChatTurn),
    error: Schema.NullOr(Schema.String),
  }),
  message: ChatPanelMessage,
}).make({
  init: () => ({ draft: '', turns: [], error: null }),
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    SubmittedQuestion: ($) => {
      const question = $.model.draft.trim()
      if (question === '') return $.model
      return $.evolve({
        draft: '',
        error: null,
        turns: (turns) => [...turns, { role: 'user', content: question }],
      }).run(AskQuestion.make({ message: question, history: $.model.turns }))
    },
    SucceededAsk: ($, { answer }) => $.evolve({ turns: (turns) => [...turns, { role: 'assistant', content: answer }] }),
    // Put the question back so the user can retry it, and keep the history free of unanswered turns.
    FailedAsk: ($, { question, reason }) =>
      $.evolve({ draft: question, error: reason, turns: (turns) => turns.slice(0, -1) }),
  },
  view: (h, model) => {
    const asking = h.isRunning(AskQuestion)
    return h.section.class('panel', 'chat').children(
      h.ol
        .class('turns')
        .attr('aria-live', 'polite')
        .children(
          model.turns.length === 0 && !asking && h.li.class('empty').children('Ask anything about the FFU documents.'),
          ...model.turns.map((turn, i) => h.li.key(`${i}`).class('turn', turn.role).children(turn.content)),
          asking && h.li.class('turn', 'assistant', 'pending').children('Thinking…'),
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
            .disabled(asking)
            .on('input', ({ value }) => ChatPanelMessage.UpdatedDraft({ draft: value })),
          h.button
            .attr('type', 'submit')
            .disabled(asking || model.draft.trim() === '')
            .children('Send'),
        ),
    )
  },
})

export const ChatPanel = ChatPanelNoDeps.pipe(Component.provide(AskQuestion.layer))
