# FFU Analyzer

Ask grounded questions about a Swedish tender package (förfrågningsunderlag) and get answers that cite
the exact page, one click away from the PDF.

**Live:** https://brick.lindwall.dev/ (behind Cloudflare Access: sign in with a @brickanta.com email address) ·
backend on Convex (EU), frontend on Cloudflare.

## What I built, why, and what's next

### What I built

- **Answers you can check.** The agent searches the documents and reads the pages it needs. Every claim
  cites a page; a citation survives only if a tool really returned that page in this conversation, so an
  invented source never reaches the user. Citations are chips that open the PDF at that page.
- **Answers that stream.** While the agent works you see what it does ("Searching for “viten”", "Reading
  AF Del 2, pages 4–5"), then the answer as it is written, its chips verified as they appear. The draft
  lives in the database, so a reload mid-answer loses nothing.
- **A project overview, generated when the upload finishes.** The project and its sites (work area,
  deposits, access roads), client, contract and payment form, and a timeline of bid, contract and
  deliverable deadlines. Documents are given a role from their filename, and each section reads only the
  ones it needs (the AF and change memos). Every fact quotes its page; the server checks the quote is
  really there and drops facts that fail, so each chip opens the page that states it.
- **Quantities and materials by discipline.** The quantity lists are parsed line by line without a model
  (every item with its AMA code, quantity and page) and split by the AMA chapters the documents print. The
  model only groups item ids into materials ("Concrete sewer pipes D150–D800", "Granite kerbs"); the totals
  are added up by code, so no quantity comes from the model, and each opens its items and their pages. They
  have their own Quantities tab; the overview lists the disciplines and links into it.
- **What a revision changed in the quantities.** The previous revision is parsed too, and items are compared
  by AMA code, text and unit: 20 quantities changed in 10.1 rev. A, each with both pages. The document's own
  revision marks are checked: one change it did not mark, and one line whose unit went missing, are flagged.
- **Retrieval that suits tender documents.** Text is extracted per page and chunked within pages. Search
  fuses embedding similarity with full-text search (reciprocal rank fusion), so both paraphrases and exact
  terms (AMA codes, "sysselsättningskrav") are found. Reading is bounded (≤ 6 pages per call), so large
  documents no longer flood the context window.
- **Revisions and change memos.** Filenames are parsed into section code, title and revision date.
  Superseded revisions are flagged to the model and in the UI, and the agent is told to check the KFU
  change memos, e.g. when asked whether 10.1's quantities changed, it compares the old and revised pages.
- **Server-side ingestion.** The browser only uploads; one Convex action per file extracts, chunks and
  embeds, with retries for rate limits and live per-file progress. Processing survives a closed tab.
  A new upload replaces the FFU atomically; the old one is deleted in the background.
- **Persisted conversations**, with history read on the server rather than trusted from the client.
  Without sign-in, conversations are not listed publicly: each browser remembers the ones it started
  (in `localStorage`), reopens the last one after a reload and lists the rest under History. A new
  project clears them.
- **Evals.** Ten hand-checked questions run through the real pipeline (`npm run eval`): 10/10 on the
  production deployment. They have already caught a filename bug and a wrong "no such date" answer.

### Why this shape

The original app sent whole documents to the model and answered without sources. For a contractor
pricing a bid, an answer is only useful if it can be verified quickly and reflects the latest revision,
so I prioritized grounding, citations and revision awareness over breadth of features.

The code is built for fast, safe change, by people and by AI agents:

- **Effect 4 end to end.** Domain logic is pure (`src/domain`); every I/O boundary is a `Context.Service`
  with a live Layer and an in-memory one, so the agent, ingestion and UI are tested without network.
  Errors are typed `Schema.TaggedError`s that travel from Convex to the browser and back into the type.
- **Effect UI** for the browser: pure `update`/`view`, I/O only in Commands, live Convex queries as
  stream queries, tested with Stories and Scenes.
- **Guardrails that run on every commit** (`npm run check`, pre-commit hook and CI): strict TypeScript,
  the Effect language service with its diagnostics as errors (floating effects, `JSON.parse`, `Date.now`,
  `process.env`, …), and Biome import rules that enforce the layer boundaries. [AGENTS.md](AGENTS.md)
  tells an agent how the repo works and what "done" means.

### What's next

- **A Stop button** for answers being written, and faster first steps (the agent's searching takes most of
  the median ~10 s).
- **More evals and an LLM judge** for open questions such as summaries and comparisons, and running evals
  in CI against a staging deployment.
- **More overview**: what revisions changed in the prose (requirements added or struck), penalties (viten) and
  qualification requirements.
- **Proper project management**: several projects side by side, sharing a project with colleagues, and
  adding or removing files over time instead of replacing everything. A changed file set can invalidate
  earlier answers, so the app should re-check conclusions drawn under the old documents and flag the
  important changes to the user (a new KFU that moves a deadline, a revised quantity).
- **Access control**: the live frontend sits behind Cloudflare Access, but the Convex backend has no
  authentication of its own: its public URL is in the browser bundle, so anyone who finds it can call its
  functions directly, including starting a new project. Next is signing in through the app itself and
  checking the user in every Convex function.
- **OCR** for scanned pages (pages without a text layer are stored empty today).

## Getting started

Requirements: Node 24+, an OpenAI API key and the FFU document set.

1. Install dependencies:

```bash
npm install
```

2. Unzip the FFU files into `data/` (gitignored: tender documents never go into the repo).
3. Start the backend ([Convex](https://docs.convex.dev)) and leave it running. The first run asks whether to log in or to run locally without an account; either works.

```bash
npx convex dev
```

4. In a second terminal, give the backend your API key and start the frontend:

```bash
npx convex env set OPENAI_API_KEY your-key-here
npm run dev
```

5. Open `http://localhost:5173`, choose the PDFs from `data/` (or run `npm run seed`), then start asking.

## Development

```bash
npm run check       # typecheck + lint + test + build (also runs as pre-commit hook and in CI)
npm run test:watch
npm run lint:fix
npm run seed        # upload every PDF under data/ to the deployment in .env.local and start an ingest job
npm run seed -- KFU # only files whose name contains "KFU"
npm run eval        # golden questions through the real chat endpoint (costs OpenAI calls), see evals/
```

Deploy: `npx convex deploy` (backend; secrets via `npx convex env set`), then `npm run deploy:web`
(builds with `.env.production` and publishes `dist/` to Cloudflare with `wrangler.jsonc`).

Architecture, layer rules and conventions: [AGENTS.md](AGENTS.md). Roadmap: [docs/PLAN.md](docs/PLAN.md).
Citations, retrieval and revisions in depth, with trade-offs and alternatives: [docs/DEEP-DIVE.md](docs/DEEP-DIVE.md).
