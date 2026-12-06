import { assert, describe, it } from '@effect/vitest'
import {
  applyHistoryChange,
  HistoryChange,
  MAX_SAVED_CONVERSATIONS,
  type SavedConversations,
  savedFor,
} from './SavedConversations.ts'

const saved: SavedConversations = {
  jobId: 'job-1',
  active: 'thread-2',
  conversations: [
    { threadId: 'thread-2', title: 'Vilka viten gäller vid försening?', startedAt: 2000 },
    { threadId: 'thread-1', title: 'När ska entreprenaden vara färdigställd?', startedAt: 1000 },
  ],
}

describe('SavedConversations', () => {
  it('keeps the history of the current project and nothing from a replaced one', () => {
    assert.strictEqual(savedFor(saved, 'job-1'), saved)
    assert.deepStrictEqual(savedFor(saved, 'job-2'), { jobId: 'job-2', active: null, conversations: [] })
    assert.deepStrictEqual(savedFor(null, 'job-1'), { jobId: 'job-1', active: null, conversations: [] })
    assert.deepStrictEqual(applyHistoryChange(saved, HistoryChange.cases.ProjectChanged.make({ jobId: 'job-2' }), 0), {
      jobId: 'job-2',
      active: null,
      conversations: [],
    })
    assert.deepStrictEqual(
      applyHistoryChange(saved, HistoryChange.cases.ProjectChanged.make({ jobId: 'job-1' }), 0),
      saved,
    )
  })

  it('puts a new conversation first and reopens it after a reload', () => {
    const next = applyHistoryChange(
      saved,
      HistoryChange.cases.Started.make({ jobId: 'job-1', threadId: 'thread-3', title: 'Vad ändrades i KFU 2?' }),
      3000,
    )
    assert.strictEqual(next.active, 'thread-3')
    assert.deepStrictEqual(
      next.conversations.map((c) => [c.threadId, c.startedAt]),
      [
        ['thread-3', 3000],
        ['thread-2', 2000],
        ['thread-1', 1000],
      ],
    )
  })

  it('starts a fresh history when a conversation starts under a new project', () => {
    const next = applyHistoryChange(
      saved,
      HistoryChange.cases.Started.make({ jobId: 'job-2', threadId: 'thread-9', title: 'Hej' }),
      5000,
    )
    assert.deepStrictEqual(next, {
      jobId: 'job-2',
      active: 'thread-9',
      conversations: [{ threadId: 'thread-9', title: 'Hej', startedAt: 5000 }],
    })
  })

  it(`keeps at most ${MAX_SAVED_CONVERSATIONS} conversations`, () => {
    let history: SavedConversations | null = null
    for (let i = 0; i < MAX_SAVED_CONVERSATIONS + 5; i += 1) {
      history = applyHistoryChange(
        history,
        HistoryChange.cases.Started.make({ jobId: 'job-1', threadId: `thread-${i}`, title: `Fråga ${i}` }),
        i,
      )
    }
    assert.strictEqual(history?.conversations.length, MAX_SAVED_CONVERSATIONS)
    assert.strictEqual(history?.conversations[0]?.threadId, `thread-${MAX_SAVED_CONVERSATIONS + 4}`)
  })

  it('switches only to conversations it knows, or to a fresh one', () => {
    const select = (threadId: string | null) =>
      applyHistoryChange(saved, HistoryChange.cases.Selected.make({ jobId: 'job-1', threadId }), 0).active
    assert.strictEqual(select('thread-1'), 'thread-1')
    assert.strictEqual(select(null), null)
    assert.strictEqual(select('thread-unknown'), 'thread-2')
  })
})
