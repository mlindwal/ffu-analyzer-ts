# 0013. Hand-checked golden questions with deterministic scoring

- Status: Accepted
- Date: 2026-12-05

## Context

Unit tests prove the wiring with scripted models; they cannot tell whether real answers are right. Prompt, tool,
retrieval and chunking changes need a measure that runs against the real pipeline.

## Decision

- `evals/cases.ts` holds questions about the sample FFU, checked by hand against the PDFs. A case names the expected
  file and pages and short fact patterns (a date, an amount); it never quotes document text. One case is
  unanswerable and must be declined (`ABSTAIN`).
- `evals/score.ts` scores deterministically: page hit, file hit, fact recall; pass means a page hit and every fact.
  Filenames are compared in NFC. A case without expected sources is judged by its facts alone.
- `npm run eval` (`scripts/eval.ts`) sends every case through the real `chat:ask` endpoint and refuses the results
  if the documents were replaced during the run. Reports go to `evals/results/`, which is gitignored because it holds
  answers.
- Every wrong answer that gets fixed adds a case. Results are compared with the last one recorded in
  `docs/PLAN.md`.

## Consequences

- Evals cost OpenAI calls and need a seeded deployment, so they are not part of `npm run check`.
- Ten cases is a small sample; open questions (summaries, comparisons) would need an LLM judge.
- `evals/score.test.ts` tests the scoring itself.
