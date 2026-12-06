# 0011. Effect UI in the browser: pure update/view, I/O in Commands

- Status: Accepted
- Date: 2026-12-05

## Context

The original browser app used React with ad-hoc fetches. The rest of the code is Effect, and the UI's interesting
behaviour (live progress, a question shown while it is answered, restoring a conversation after a reload) is state
logic that should be testable without a browser.

## Decision

- The app uses `effect/ui`. A component is Schemas (props, model, message, events) plus pure `init`, `update` and
  `view`. Messages are past-tense facts (`SubmittedQuestion`, `SucceededAsk`).
- I/O happens only in `Command.Service`s declared in the file of the component that runs them (`AskQuestion`,
  `UploadFfu`). Components provide their own Layers with `Component.provide`; `src/web/main.ts` provides platform
  Layers (Convex, HTTP, `localStorage`) and app-wide shared state.
- `src/web/backend/Convex.ts` is the only way to Convex: `query`, `mutation`, `action` as Effects and `watch` as a
  Stream. Live data is a `Query.StreamService` over `watch`.
- Cross-panel state lives in the nearest common parent (`App`); children report with events.
- Model output is untrusted text: answers render as Markdown through `MarkdownParser.parseMarkdownLenient` and
  `Markdown.view`, without raw HTML.

## Consequences

- `update` is tested with Stories, the view with Scenes, both without a browser (`*.story.test.ts`,
  `*.scene.test.ts`).
- `effect/ui` is unstable and new; the pinned Effect version applies ([ADR 0002](0002-effect-for-all-logic.md)).
- A `File` is not plain data, so it travels in messages and Command arguments, never in a model.
