import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { AskQuestion, ChatPanelMessage, ChatPanelNoDeps } from './ChatPanel.ts'

describe('ChatPanel', () => {
  it.effect('asks with the earlier turns as history and shows the answer', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.given((model) => ({
        ...model,
        turns: [
          { role: 'user', content: 'Vad är sista anbudsdag?' },
          { role: 'assistant', content: '2025-06-02.' },
        ],
      }))

      s.send(ChatPanelMessage.UpdatedDraft({ draft: '  Och vitesbeloppet? ' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(AskQuestion)
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        message: 'Och vitesbeloppet?',
        history: [
          { role: 'user', content: 'Vad är sista anbudsdag?' },
          { role: 'assistant', content: '2025-06-02.' },
        ],
      })
      assert.strictEqual(s.model.draft, '')
      assert.strictEqual(s.model.turns.at(-1)?.content, 'Och vitesbeloppet?')

      s.resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ answer: '5 000 kr per dag.' }))
      assert.deepStrictEqual(s.model.turns.at(-1), { role: 'assistant', content: '5 000 kr per dag.' })
    }),
  )

  it.effect('ignores an empty question', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.send(ChatPanelMessage.UpdatedDraft({ draft: '   ' })).send(ChatPanelMessage.SubmittedQuestion())
      assert.lengthOf(s.pending, 0)
      assert.lengthOf(s.model.turns, 0)
    }),
  )

  it.effect('puts a failed question back in the input and shows why', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatPanelNoDeps, {})
      s.send(ChatPanelMessage.UpdatedDraft({ draft: 'Vem är beställare?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .resolve(AskQuestion, ChatPanelMessage.FailedAsk({ question: 'Vem är beställare?', reason: 'Rate limited' }))

      assert.strictEqual(s.model.draft, 'Vem är beställare?')
      assert.strictEqual(s.model.error, 'Rate limited')
      assert.lengthOf(s.model.turns, 0)
    }),
  )
})
