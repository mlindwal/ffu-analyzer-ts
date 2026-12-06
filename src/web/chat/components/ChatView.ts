import { DateTime } from 'effect'
import type { Html } from 'effect/ui/html'
import type { ChatMessage } from '#domain/Chat'
import type { Citation } from '#domain/Citations'
import type { SavedConversation } from '#domain/SavedConversations'
import { AnswerView, SourceList } from './AnswerView.ts'
import { ChatPanelMessage } from './ChatPanelMessage.ts'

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

export const SUGGESTED_QUESTIONS = [
  'När ska entreprenaden vara färdigställd?',
  'Vilka viten gäller vid försening?',
  'Vad ändrades i ändrings-PM:en?',
] as const

type H = Html.H<ChatPanelMessage>

export interface ChatViewState {
  readonly threadId: string | null
  readonly asking: string | null
  readonly thinkingStep: number
  readonly historyOpen: boolean
  readonly messages: ReadonlyArray<ChatMessage>
  readonly conversations: ReadonlyArray<SavedConversation>
}

const startedLabel = (startedAt: number) =>
  DateTime.formatLocal(DateTime.makeUnsafe(startedAt), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const onCite = ({ documentId, filename, page }: Citation) =>
  ChatPanelMessage.ClickedCitation({ source: { documentId, filename, page } })

export const conversationTitle = (state: ChatViewState): string | null =>
  state.conversations.find((c) => c.threadId === state.threadId && state.threadId !== null)?.title ??
  state.messages.find((m) => m.role === 'user')?.content ??
  state.asking

export const pendingQuestion = (state: ChatViewState): string | null => {
  const last = state.messages.at(-1)
  const alreadyStored = last?.role === 'user' && last.content === state.asking
  return alreadyStored ? null : state.asking
}

const historyButton = (h: H, state: ChatViewState) =>
  h.button
    .attr('type', 'button')
    .class('secondary')
    .attr('aria-expanded', state.historyOpen ? 'true' : 'false')
    .attr('aria-controls', 'conversation-history')
    .on('click', ChatPanelMessage.ToggledHistory())
    .children(`History (${state.conversations.length})`)

const newConversationButton = (h: H, state: ChatViewState) =>
  h.button
    .attr('type', 'button')
    .class('secondary')
    .disabled(state.asking !== null)
    .on('click', ChatPanelMessage.ClickedNewConversation())
    .attr('aria-label', 'New conversation')
    .children('New', h.span.class('wide-only').children(' conversation'))

const savedConversationItem = (h: H, state: ChatViewState, conversation: SavedConversation) => {
  const current = conversation.threadId === state.threadId
  return h.li.key(conversation.threadId).children(
    h.button
      .attr('type', 'button')
      .class('conversation', current ? 'current' : 'other')
      .attr('aria-current', current ? 'true' : 'false')
      .disabled(state.asking !== null)
      .on('click', ChatPanelMessage.ClickedSavedConversation({ threadId: conversation.threadId }))
      .children(
        h.span.class('title').children(conversation.title),
        h.span.class('when').children(startedLabel(conversation.startedAt)),
      ),
  )
}

const historyList = (h: H, state: ChatViewState) =>
  h.nav
    .class('history')
    .attr('id', 'conversation-history')
    .attr('aria-label', 'Earlier conversations')
    .children(
      h.p.class('history-note').children('Saved in this browser only. Starting a new project clears them.'),
      h.ul.children(...state.conversations.map((c) => savedConversationItem(h, state, c))),
    )

export const chatHeader = (h: H, state: ChatViewState) => {
  const title = conversationTitle(state)
  const hasHistory = state.conversations.length > 0
  return h.div
    .class('chat-header')
    .children(
      title === null
        ? h.h2.children('Conversation')
        : h.h2.class('conversation-title').attr('title', title).children(title),
      h.div
        .class('chat-actions')
        .children(hasHistory && historyButton(h, state), state.threadId !== null && newConversationButton(h, state)),
      state.historyOpen && hasHistory && historyList(h, state),
    )
}

const emptyConversation = (h: H) =>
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
    )

const storedTurn = (h: H, message: ChatMessage) =>
  h.li
    .key(message.id)
    .class('turn', message.role)
    .children(
      message.role === 'assistant'
        ? AnswerView(h, { markdown: message.content, citations: message.citations, onCite })
        : h.div.class('content').children(message.content),
      SourceList(h, { citations: message.citations, onCite }),
    )

const thinkingTurn = (h: H, thinkingStep: number) =>
  h.li
    .key('pending-answer')
    .class('turn', 'assistant', 'pending')
    .children(
      h.span.class('visually-hidden').children('Searching the documents…'),
      h.span
        .key(`phrase-${thinkingStep}`)
        .class('thinking')
        .attr('aria-hidden', 'true')
        .children(`${THINKING_PHRASES[thinkingStep % THINKING_PHRASES.length]}…`),
    )

export const turnList = (h: H, state: ChatViewState) => {
  const pending = pendingQuestion(state)
  return h.ol
    .class('turns')
    .attr('aria-live', 'polite')
    .children(
      state.messages.length === 0 && state.asking === null && emptyConversation(h),
      ...state.messages.map((message) => storedTurn(h, message)),
      pending !== null &&
        h.li.key('pending-question').class('turn', 'user').children(h.div.class('content').children(pending)),
      state.asking !== null && thinkingTurn(h, state.thinkingStep),
    )
}

export const composer = (h: H, draft: string, asking: string | null) =>
  h.form
    .class('ask')
    .on('submit', ChatPanelMessage.SubmittedQuestion())
    .children(
      h.input
        .attr('aria-label', 'Question')
        .attr('placeholder', 'Ask about the FFU documents')
        .value(draft)
        .disabled(asking !== null)
        .on('input', ({ value }) => ChatPanelMessage.UpdatedDraft({ draft: value })),
      h.button
        .attr('type', 'submit')
        .disabled(asking !== null || draft.trim() === '')
        .children('Send'),
    )
