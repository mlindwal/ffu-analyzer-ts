import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Component } from 'effect/ui'
import { Story } from 'effect/ui/testing'
import { HistoryChange, type SavedConversations } from '#domain/SavedConversations'
import { AskQuestion, ChatPanelNoDeps, RecordHistory, StartThread } from './ChatPanel.ts'
import { ChatPanelMessage } from './ChatPanelMessage.ts'
import { SUGGESTED_QUESTIONS, THINKING_PHRASES } from './ChatView.ts'

const turn = (id: string, role: 'user' | 'assistant', content: string) => ({ id, role, content, citations: [] })
const threadOf = (messages: ReadonlyArray<ReturnType<typeof turn>>) => ({ messages, draft: null })
const progress = (jobId: string) => ({ jobId, total: 1, files: [] })
const saved: SavedConversations = {
  jobId: 'job-1',
  active: 'thread-2',
  conversations: [
    { threadId: 'thread-2', title: 'Vilka viten gäller?', startedAt: 2000 },
    { threadId: 'thread-1', title: 'När är slutbesiktning?', startedAt: 1000 },
  ],
}

const makeWithoutProject = () =>
  Story.make(ChatPanelNoDeps, {}).pipe(Effect.map((s) => s.loaded('project', null).loaded('saved', null)))

const makeForProject = (history: SavedConversations | null) =>
  Story.make(ChatPanelNoDeps, {}).pipe(
    Effect.map((s) =>
      s
        .loaded('saved', history)
        .loaded('project', progress('job-1'))
        .expectExact(RecordHistory.make({ change: HistoryChange.cases.ProjectChanged.make({ jobId: 'job-1' }) }))
        .resolve(RecordHistory, Component.noop),
    ),
  )

describe('ChatPanel', () => {
  it.effect('shows the question until its stored answer arrives, then asks follow-ups in the same thread', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
      s.send(ChatPanelMessage.UpdatedDraft({ draft: '  Vad är sista anbudsdag? ' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(StartThread.make({ question: 'Vad är sista anbudsdag?' }))
        .resolve(
          StartThread,
          ChatPanelMessage.StartedThread({ threadId: 'thread-1', question: 'Vad är sista anbudsdag?' }),
        )
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Vad är sista anbudsdag?' }))
      assert.strictEqual(s.model.draft, '')
      assert.strictEqual(s.model.asking, 'Vad är sista anbudsdag?')

      s.resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
      assert.strictEqual(s.model.threadId, 'thread-1')
      assert.strictEqual(s.model.asking, 'Vad är sista anbudsdag?')
      assert.isTrue(s.model.answered)

      s.loaded('thread', threadOf([turn('m1', 'user', 'Vad är sista anbudsdag?')]))
      assert.strictEqual(s.model.asking, 'Vad är sista anbudsdag?')
      const first = [turn('m1', 'user', 'Vad är sista anbudsdag?'), turn('m2', 'assistant', '2025-06-10.')]
      s.loaded('thread', threadOf(first))
      assert.deepStrictEqual(s.model, {
        draft: '',
        threadId: 'thread-1',
        asking: null,
        answered: false,
        thinkingStep: 0,
        error: null,
        jobId: null,
        restored: true,
        historyOpen: false,
      })

      s.send(ChatPanelMessage.UpdatedDraft({ draft: 'Och vitet?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Och vitet?' }))
        .loaded(
          'thread',
          threadOf([...first, turn('m3', 'user', 'Och vitet?'), turn('m4', 'assistant', '1 % per vecka.')]),
        )
      assert.strictEqual(s.model.asking, 'Och vitet?')
      s.resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
      assert.strictEqual(s.model.asking, null)
    }),
  )

  it.effect('ignores empty questions and questions while one is being answered', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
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
      const s = yield* makeWithoutProject()
      s.given((model) => ({ ...model, threadId: 'thread-1', draft: 'Hej' }), { thread: threadOf([]) })
        .send(ChatPanelMessage.SubmittedQuestion())
        .resolve(
          AskQuestion,
          ChatPanelMessage.FailedAsk({ question: 'Hej', reason: 'Start a new one.', threadGone: true }),
        )
      assert.deepStrictEqual(s.model, {
        draft: 'Hej',
        threadId: null,
        asking: null,
        answered: false,
        thinkingStep: 0,
        error: 'Start a new one.',
        jobId: null,
        restored: true,
        historyOpen: false,
      })
    }),
  )

  it.effect('starts over on New conversation', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
      s.given((model) => ({ ...model, threadId: 'thread-1', error: 'old' }), { thread: threadOf([]) }).send(
        ChatPanelMessage.ClickedNewConversation(),
      )
      assert.deepStrictEqual(s.model, {
        draft: '',
        threadId: null,
        asking: null,
        answered: false,
        thinkingStep: 0,
        error: null,
        jobId: null,
        restored: true,
        historyOpen: false,
      })
    }),
  )

  it.effect('rotates the loading phrase only while an answer is on its way', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
      assert.deepStrictEqual(s.subscriptions, [])

      s.send(ChatPanelMessage.UpdatedDraft({ draft: 'Vad gäller för vite?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .expectExact(StartThread.make({ question: 'Vad gäller för vite?' }))
        .resolve(
          StartThread,
          ChatPanelMessage.StartedThread({ threadId: 'thread-1', question: 'Vad gäller för vite?' }),
        )
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Vad gäller för vite?' }))
        .loaded('thread', threadOf([turn('m1', 'user', 'Vad gäller för vite?')]))
      assert.deepStrictEqual(s.subscriptions, ['thinking'])
      s.subscription('thinking', ChatPanelMessage.TickedThinking()).subscription(
        'thinking',
        ChatPanelMessage.TickedThinking(),
      )
      assert.strictEqual(s.model.thinkingStep, 2)
      assert.isAbove(THINKING_PHRASES.length, 2)

      s.resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
      assert.deepStrictEqual(s.subscriptions, ['thinking'])
      s.loaded('thread', threadOf([turn('m1', 'user', 'Vad gäller för vite?'), turn('m2', 'assistant', '1 %.')]))
      assert.deepStrictEqual(s.subscriptions, [])
    }),
  )

  it.effect('gives the question back when no thread can be started', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
      s.send(ChatPanelMessage.UpdatedDraft({ draft: 'Vad gäller?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .resolve(
          StartThread,
          ChatPanelMessage.FailedAsk({ question: 'Vad gäller?', reason: 'No documents yet', threadGone: false }),
        )
        .expectNone()
      assert.deepInclude(s.model, { draft: 'Vad gäller?', asking: null, threadId: null, error: 'No documents yet' })
    }),
  )

  it.effect('asks a suggested question in one click', () =>
    Effect.gen(function* () {
      const s = yield* makeWithoutProject()
      s.send(ChatPanelMessage.ClickedSuggestion({ question: SUGGESTED_QUESTIONS[0] }))
        .expectExact(StartThread.make({ question: SUGGESTED_QUESTIONS[0] }))
        .resolve(
          StartThread,
          ChatPanelMessage.StartedThread({ threadId: 'thread-1', question: SUGGESTED_QUESTIONS[0] }),
        )
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: SUGGESTED_QUESTIONS[0] }))
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
        .loaded('thread', threadOf([]))
    }),
  )

  it.effect('reopens the conversation that was open before a reload', () =>
    Effect.gen(function* () {
      const s = yield* makeForProject(saved)
      assert.strictEqual(s.model.threadId, 'thread-2')
      s.loaded('thread', threadOf([]))
    }),
  )

  it.effect('remembers a conversation started under the current project once, however many questions follow', () =>
    Effect.gen(function* () {
      const s = yield* makeForProject(null)
      assert.strictEqual(s.model.threadId, null)
      s.send(ChatPanelMessage.ClickedSuggestion({ question: SUGGESTED_QUESTIONS[1] }))
        .resolve(
          StartThread,
          ChatPanelMessage.StartedThread({ threadId: 'thread-9', question: SUGGESTED_QUESTIONS[1] }),
        )
        .expectExact(
          AskQuestion.make({ threadId: 'thread-9', message: SUGGESTED_QUESTIONS[1] }),
          RecordHistory.make({
            change: HistoryChange.cases.Started.make({
              jobId: 'job-1',
              threadId: 'thread-9',
              title: SUGGESTED_QUESTIONS[1],
            }),
          }),
        )
        .resolve(RecordHistory, Component.noop)
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-9' }))
        .loaded('thread', threadOf([turn('m1', 'user', SUGGESTED_QUESTIONS[1]), turn('m2', 'assistant', '1 %.')]))
        .send(ChatPanelMessage.UpdatedDraft({ draft: 'Och bonus?' }))
        .send(ChatPanelMessage.SubmittedQuestion())
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-9' }))
        .expectNone()
    }),
  )

  it.effect('switches to an earlier conversation, and back to a fresh one', () =>
    Effect.gen(function* () {
      const s = yield* makeForProject(saved)
      s.loaded('thread', threadOf([])).send(ChatPanelMessage.ToggledHistory())
      assert.isTrue(s.model.historyOpen)

      s.send(ChatPanelMessage.ClickedSavedConversation({ threadId: 'thread-1' }))
        .expectExact(
          RecordHistory.make({ change: HistoryChange.cases.Selected.make({ jobId: 'job-1', threadId: 'thread-1' }) }),
        )
        .resolve(RecordHistory, Component.noop)
        .loaded('thread', threadOf([]))
      assert.strictEqual(s.model.threadId, 'thread-1')
      assert.isFalse(s.model.historyOpen)

      s.send(ChatPanelMessage.ClickedNewConversation())
        .expectExact(
          RecordHistory.make({ change: HistoryChange.cases.Selected.make({ jobId: 'job-1', threadId: null }) }),
        )
        .resolve(RecordHistory, Component.noop)
      assert.strictEqual(s.model.threadId, null)
    }),
  )

  it.effect('leaves the open conversation and clears the history when the project is replaced', () =>
    Effect.gen(function* () {
      const s = yield* makeForProject(saved)
      s.loaded('thread', threadOf([]))
        .loaded('project', progress('job-2'))
        .expectExact(RecordHistory.make({ change: HistoryChange.cases.ProjectChanged.make({ jobId: 'job-2' }) }))
        .resolve(RecordHistory, Component.noop)
      assert.strictEqual(s.model.threadId, null)
      assert.strictEqual(s.model.jobId, 'job-2')
    }),
  )
})
