import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { AskQuestion, ChatPanelMessage, ChatPanelNoDeps } from './ChatPanel.ts'

describe('ChatPanel', () => {
  it.effect('starts a thread with the first question and keeps asking in it', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.send(ChatPanelMessage.UpdatedDraft({ draft: '  Vad är sista anbudsdag? ' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(AskQuestion.make({ threadId: null, message: 'Vad är sista anbudsdag?' }))
      assert.strictEqual(s.model.draft, '')
      assert.strictEqual(s.model.asking, 'Vad är sista anbudsdag?')

      s.resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
      assert.deepStrictEqual(s.model, { draft: '', threadId: 'thread-1', asking: null, error: null })

      s.loaded('messages', [])
        .send(ChatPanelMessage.UpdatedDraft({ draft: 'Och vitet?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Och vitet?' }))
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
    }),
  )

  it.effect('ignores empty questions and questions while one is being answered', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.send(ChatPanelMessage.UpdatedDraft({ draft: '   ' })).send(ChatPanelMessage.SubmittedQuestion())
      assert.lengthOf(s.pending, 0)

      s.given((model) => ({ ...model, asking: 'Första frågan', draft: 'Andra' })).send(
        ChatPanelMessage.SubmittedQuestion(),
      )
      assert.lengthOf(s.pending, 0)
    }),
  )

  it.effect('puts a failed question back and leaves a replaced thread', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.given((model) => ({ ...model, threadId: 'thread-1', draft: 'Hej' }), { messages: [] })
        .send(ChatPanelMessage.SubmittedQuestion())
        .resolve(
          AskQuestion,
          ChatPanelMessage.FailedAsk({ question: 'Hej', reason: 'Start a new one.', threadGone: true }),
        )
      assert.deepStrictEqual(s.model, { draft: 'Hej', threadId: null, asking: null, error: 'Start a new one.' })
    }),
  )

  it.effect('starts over on New conversation', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.given((model) => ({ ...model, threadId: 'thread-1', error: 'old' }), { messages: [] }).send(
        ChatPanelMessage.ClickedNewConversation(),
      )
      assert.deepStrictEqual(s.model, { draft: '', threadId: null, asking: null, error: null })
    }),
  )
})
