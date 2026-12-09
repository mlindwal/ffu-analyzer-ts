import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Component } from 'effect/ui'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator } from 'effect/ui/testing'
import { HistoryChange } from '#domain/SavedConversations'
import { FollowLatest } from '../FollowLatest.ts'
import { AskQuestion, ChatPanelNoDeps, RecordHistory, StartThread } from './ChatPanel.ts'
import { ChatPanelEvent, ChatPanelMessage } from './ChatPanelMessage.ts'

const citation = { n: 1, documentId: 'doc-7', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }
const messages = [
  { id: 'm1', role: 'user' as const, content: 'Vilka krav?', citations: [] },
  {
    id: 'm2',
    role: 'assistant' as const,
    content: 'Entreprenören ska erbjuda **en heltidstjänst** [1].\n\n- Rapportering kvartalsvis',
    citations: [citation],
  },
]

const threadOf = (list: typeof messages) => ({ messages: list, draft: null })

describe('ChatPanel view', () => {
  it.effect('renders answers as Markdown and opens a cited page from its chip or the source list', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChatPanelNoDeps, {})
      s.loaded('project', null)
        .loaded('saved', null)
        .expectMount(FollowLatest())
        .expect(HtmlLocator.role('heading', { name: 'Conversation' }))
        .toExist()
        .type(HtmlLocator.role('textbox', { name: 'Question' }), 'Vilka krav?')
        .click(HtmlLocator.role('button', { name: 'Send' }))
        .expectExact(StartThread.make({ question: 'Vilka krav?' }))
        .resolve(StartThread, ChatPanelMessage.StartedThread({ threadId: 'thread-1', question: 'Vilka krav?' }))
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Vilka krav?' }))
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
        .loaded('thread', threadOf(messages))
        .expect(HtmlLocator.role('heading', { name: 'Vilka krav?' }))
        .toExist()
        .expect(Locator.tag('strong'))
        .toHaveText('en heltidstjänst')
        .expect(Locator.tag('li').pipe(Locator.inside(Locator.tag('ul'))))
        .toHaveText('Rapportering kvartalsvis')
        .click(HtmlLocator.role('button', { name: 'Source 1: 13.7 Sysselsättningskrav.pdf, page 2' }))
        .emitted(
          ChatPanelEvent.OpenedCitation({ source: { documentId: 'doc-7', filename: citation.filename, page: 2 } }),
        )
        .click(HtmlLocator.role('button', { name: /13\.7 Sysselsättningskrav\.pdf\s*p\. 2/ }))
        .emitted(
          ChatPanelEvent.OpenedCitation({ source: { documentId: 'doc-7', filename: citation.filename, page: 2 } }),
        )
    }),
  )

  it.effect('lists earlier conversations under History and opens one', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChatPanelNoDeps, {})
      s.loaded('saved', {
        jobId: 'job-1',
        active: null,
        conversations: [
          { threadId: 'thread-2', title: 'Vilka viten gäller?', startedAt: 2000 },
          { threadId: 'thread-1', title: 'När är slutbesiktning?', startedAt: 1000 },
        ],
      })
        .loaded('project', { jobId: 'job-1', total: 1, files: [] })
        .resolve(RecordHistory, Component.noop)
        .expectMount(FollowLatest())
        .click(HtmlLocator.role('button', { name: 'History (2)' }))
        .expect(HtmlLocator.role('button', { name: /När är slutbesiktning\?/ }))
        .toExist()
        .click(HtmlLocator.role('button', { name: /När är slutbesiktning\?/ }))
        .expectExact(
          RecordHistory.make({ change: HistoryChange.cases.Selected.make({ jobId: 'job-1', threadId: 'thread-1' }) }),
        )
        .resolve(RecordHistory, Component.noop)
        .loaded('thread', threadOf([]))
        .expect(HtmlLocator.role('heading', { name: 'När är slutbesiktning?' }))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'History (2)' }))
        .toHaveAttribute('aria-expanded', 'false')
    }),
  )

  it.effect('shows the step the agent is on, then the answer as it is written, with working chips', () =>
    Effect.gen(function* () {
      const question = messages[0]
      const s = yield* HtmlScene.make(ChatPanelNoDeps, {})
      s.loaded('project', null)
        .loaded('saved', null)
        .expectMount(FollowLatest())
        .type(HtmlLocator.role('textbox', { name: 'Question' }), 'Vilka krav?')
        .click(HtmlLocator.role('button', { name: 'Send' }))
        .expectExact(StartThread.make({ question: 'Vilka krav?' }))
        .resolve(StartThread, ChatPanelMessage.StartedThread({ threadId: 'thread-1', question: 'Vilka krav?' }))
        .expectExact(AskQuestion.make({ threadId: 'thread-1', message: 'Vilka krav?' }))
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
        .loaded('thread', {
          messages: question === undefined ? [] : [question],
          draft: { text: '', activity: 'Searching for “sysselsättningskrav”', citations: [] },
        })
        .expect(Locator.text('Searching for “sysselsättningskrav”'))
        .toExist()
        .expect(Locator.className('turns'))
        .toHaveAttribute('aria-busy', 'true')
        .expect(HtmlLocator.role('textbox', { name: 'Question' }))
        .toBeDisabled()
        .loaded('thread', {
          messages: question === undefined ? [] : [question],
          draft: { text: 'Entreprenören ska erbjuda **en heltidstjänst** [1]', activity: null, citations: [citation] },
        })
        .expect(Locator.text('Searching for “sysselsättningskrav”'))
        .toBeAbsent()
        .expect(Locator.tag('strong'))
        .toHaveText('en heltidstjänst')
        .click(HtmlLocator.role('button', { name: 'Source 1: 13.7 Sysselsättningskrav.pdf, page 2' }))
        .emitted(
          ChatPanelEvent.OpenedCitation({ source: { documentId: 'doc-7', filename: citation.filename, page: 2 } }),
        )
        .loaded('thread', threadOf(messages))
        .expect(Locator.className('turns'))
        .toHaveAttribute('aria-busy', 'false')
        .expect(HtmlLocator.role('textbox', { name: 'Question' }))
        .toBeDisabled(false)
    }),
  )
})
