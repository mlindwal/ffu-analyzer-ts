# 0009. A tool-using agent whose citations are verified against its reads

- Status: Accepted
- Date: 2026-12-05

## Context

The original app sent whole documents to the model and answered without sources. An FFU is about 566 pages: too
large and expensive to send per question, and an answer without a page cannot be checked. Models also invent
plausible-looking references.

## Decision

- `ChatAgent.answer` (`src/server/chat/ChatAgent.ts`) runs a tool-calling loop of at most `MAX_TOOL_STEPS` model
  turns. The model gets a system prompt (`systemPrompt`) with the rules and the list of documents (id, filename,
  pages, revision date, superseded flag), the thread's history and the question.
- Two tools: `search_documents` ([ADR 0008](0008-hybrid-retrieval-rrf.md)) and `read_pages`, clamped to
  `MAX_PAGES_PER_READ` consecutive pages so one result cannot flood the context. Tool arguments are decoded with
  Schema. A tool failure (`DocumentNotFound`, `EmbeddingError`) is returned to the model as the result
  (`failureMode: 'return'`) so it can recover.
- The model cites as `[[<document id>:<page>]]` (`citationMarker`). `seenPages` collects every page a tool returned
  in this answer, and `resolveCitations` (`src/domain/Citations.ts`) keeps only markers for those pages, numbers
  them `[n]` in order of appearance (one number per page) and drops the rest, counting them.
- The prompt requires reading the full page before stating a date, amount or requirement, or that something is
  missing. An eval found an answer that claimed "no exact completion date" from an excerpt that stopped just before
  it.
- Running out of steps fails with `ToolStepLimitExceeded`; provider errors become `LanguageModelError`.

## Consequences

- An invented source never reaches the user; every citation is a page the model was shown.
- A page seen only as a search excerpt still counts as seen; the prompt rule and the evals cover that gap.
- History carries text only: a follow-up must call tools again to cite.
- Answers arrive whole (no streaming) after a few model turns.
- `src/server/chat/ChatAgent.test.ts` drives the loop with `ScriptedLanguageModel`.
