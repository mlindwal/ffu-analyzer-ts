# 0012. Threads on the server, each browser remembers its own

- Status: Accepted
- Date: 2026-12-05

## Context

Follow-up questions need history, and a client-supplied history could inject fake earlier turns. There is no
sign-in, so listing every thread on the server would show everyone's questions to everyone.

## Decision

- Threads and messages are stored on the server, scoped to the ingest job ([ADR 0005](0005-job-scoped-data.md)).
  `Conversation.ask` stores the question, reads the history before it on the server (`historyBefore`), answers and
  stores the answer. If anything fails, the question is deleted again, so a thread never shows an unanswered
  question.
- The browser watches a thread's messages live and shows the question being answered until the stored copy and
  its answer arrive.
- Each browser remembers the threads it started (id, first question, time) in `localStorage` through
  `ConversationHistory` (`src/web/chat/ConversationHistory.ts`), scoped to the project; `SavedConversations`
  (`src/domain/SavedConversations.ts`) holds the pure rules. The open conversation reopens after a reload. A new
  project drops the saved history, since its threads are gone.
- Storage problems (private mode, a full quota, edited data) only cost the history, never the chat.

## Consequences

- No conversation is listed publicly, without accounts.
- History does not follow a user across browsers; sign-in would replace this.
- `src/server/chat/Conversation.test.ts`, `src/domain/SavedConversations.test.ts` and the ChatPanel stories cover it.
