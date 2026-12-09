# 0015. Stream answers through a draft row that the thread query carries

- Status: Accepted
- Date: 2026-12-09

## Context

An answer took a median of about 10 s to arrive whole, and most of that time goes to the agent's search and read
steps rather than to writing. Convex actions return once, and the browser talks to Convex only through its client
(`src/web/backend/Convex.ts`), so there is no response stream to the browser without a second transport. Citations
must stay verified while text is still arriving: a chip may never show a page no tool returned, and its number must
not change.

## Decision

- The agent streams (`Chat.streamText` with `maxSteps`, `src/server/chat/ChatAgent.ts`) and reports an
  `AnswerDraft` (`src/domain/Chat.ts`): the current step (`describeToolCall`, e.g. "Reading AF Del 2, pages 4–5"),
  then the text as it is written. Only the text of a round without tool calls is shown; text written before a tool
  call is taken back.
- Live citations follow the final rule: markers resolve only against pages a tool has returned so far, an unfinished
  marker at the end is held back (`resolvePartialCitations`, `src/domain/Citations.ts`), and chips number in order
  of first use, so a chip keeps its number as the text grows. The stored answer is still resolved with `seenPages`
  over the full transcript.
- `Conversation.ask` saves the draft in one `drafts` row per thread (`saveDraft`, `src/server/chat/ThreadQueries.ts`),
  at most every `DRAFT_INTERVAL_MS` and on every new step. Draft writes are best-effort: a failed write is logged
  and the answer carries on.
- Storing the answer deletes the draft in the same mutation (`addMessage`); a failed answer deletes the question and
  the draft (`deleteMessage`); the stale-data cleanup deletes drafts with their thread.
- The browser reads messages and draft from one live query (`threads.get`, `src/web/queries/LiveThread.ts`), so
  the stored answer replaces the draft in a single update, never shown twice or not at all.
- The browser starts a thread (`threads.start`) before asking its first question, so it watches the thread while
  the first answer is written; `chat.ask` returns only once the answer is stored.
- The loading phrases stay, with the current step under them, until text arrives. The answer list is `aria-busy`
  while an answer is written, so screen readers announce it once; it follows new text only while the reader is at
  the bottom (`src/web/chat/FollowLatest.ts`).

## Consequences

- A reload or a closed tab mid-answer loses nothing: the draft is in the database and the answer completes.
- `chat:ask` still returns the thread id once the answer is stored, so `npm run eval` is unchanged.
- About four writes a second per answer being written, well within the deployment's write rate.
- A draft whose action is killed outright (not failed, which cleans up) stays until the next answer in that thread
  or the next project. Nothing reads its age yet.
- There is no Stop button: an action cannot be cancelled from the browser without a cancel flag it checks.
- `src/domain/Citations.test.ts` (every prefix of an answer), `src/server/chat/ChatAgent.test.ts`,
  `src/server/chat/Conversation.test.ts` and the ChatPanel scenes cover it.
