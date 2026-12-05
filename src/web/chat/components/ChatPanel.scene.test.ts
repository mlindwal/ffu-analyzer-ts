import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator } from 'effect/ui/testing'
import { AskQuestion, ChatPanelEvent, ChatPanelMessage, ChatPanelNoDeps } from './ChatPanel.ts'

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

describe('ChatPanel view', () => {
  it.effect('renders answers as Markdown and opens a cited page from its chip or the source list', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChatPanelNoDeps, {})
      s.type(HtmlLocator.role('textbox', { name: 'Question' }), 'Vilka krav?')
        .click(HtmlLocator.role('button', { name: 'Send' }))
        .expectExact(AskQuestion.make({ threadId: null, message: 'Vilka krav?' }))
        .resolve(AskQuestion, ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }))
        .loaded('messages', messages)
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
})
