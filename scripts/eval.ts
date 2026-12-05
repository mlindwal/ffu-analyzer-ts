/**
 * Runs evals/cases.ts against a deployment through the real chat endpoint
 * (retrieval, tools, model, citations) and prints a scorecard. Costs OpenAI calls,
 * so it is not part of `npm run check`.
 *
 *   npm run eval                    # deployment from .env.local
 *   npm run eval -- warranty turnover   # only these case ids
 *
 * The full report, answers included, goes to evals/results/ (gitignored: it holds document text).
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { ConvexHttpClient } from 'convex/browser'
import { Clock, Config, Console, DateTime, Effect, Schema } from 'effect'
import { api } from '../convex/_generated/api.js'
import { cases, type EvalCase } from '../evals/cases.ts'
import { type Answer, type Score, scoreAnswer, summarize } from '../evals/score.ts'

const CONCURRENCY = 3
const RESULTS_DIR = 'evals/results'

class EvalCallFailed extends Schema.TaggedError<EvalCallFailed>()('EvalCallFailed', { message: Schema.String }) {}

const encodeReport = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: 2 }))

const percent = (x: number) => `${Math.round(x * 100)}%`

const run = Effect.gen(function* () {
  const url = yield* Config.String('CONVEX_URL').pipe(Config.orElse(() => Config.String('VITE_CONVEX_URL')))
  const convex = new ConvexHttpClient(url)
  const only = process.argv.slice(2)
  const selected = cases.filter((c) => only.length === 0 || only.includes(c.id))
  const call = <A>(f: () => Promise<A>) =>
    Effect.tryPromise({ try: f, catch: (cause) => new EvalCallFailed({ message: String(cause) }) })

  const currentJob = call(() => convex.query(api.ingestJobs.progress, {})).pipe(
    Effect.map((progress) => (progress === null ? null : { id: progress.jobId, total: progress.total })),
  )
  const jobBefore = yield* currentJob.pipe(Effect.orDie)
  if (jobBefore === null)
    return yield* Console.error('No documents processed on this deployment. Run `npm run seed` first.')
  yield* Console.log(
    `Evaluating ${selected.length} case(s) against ingest job ${jobBefore.id} (${jobBefore.total} files)`,
  )

  const ask = Effect.fn('eval.ask')(function* (testCase: EvalCase) {
    const started = yield* Clock.currentTimeMillis
    const threadId = yield* call(() => convex.action(api.chat.ask, { threadId: null, message: testCase.question }))
    const messages = (yield* call(() => convex.query(api.threads.messages, { threadId }))) ?? []
    const last = messages.at(-1)
    const answer: Answer = { text: last?.role === 'assistant' ? last.content : '', citations: last?.citations ?? [] }
    const seconds = ((yield* Clock.currentTimeMillis) - started) / 1000
    return { testCase, answer, seconds, error: null }
  })

  const results = yield* Effect.forEach(
    selected,
    (testCase) =>
      ask(testCase).pipe(
        Effect.catchTag('EvalCallFailed', ({ message }) =>
          Effect.succeed({ testCase, answer: { text: '', citations: [] }, seconds: 0, error: message }),
        ),
      ),
    { concurrency: CONCURRENCY },
  )
  const scores: Array<Score & { readonly seconds: number; readonly error: string | null }> = results.map((r) => ({
    ...scoreAnswer(r.testCase, r.answer),
    seconds: r.seconds,
    error: r.error,
  }))
  const summary = summarize(scores)
  // A new ingest job replaces all documents and threads, so answers after it are not comparable.
  const jobAfter = yield* currentJob.pipe(Effect.orDie)
  if (jobAfter?.id !== jobBefore.id) {
    yield* Console.error(
      `The documents were replaced during the run (job ${jobAfter?.id ?? 'none'}); discard these results.`,
    )
    process.exitCode = 1
  }

  yield* Console.log('\ncase                     pass  page  file  facts  cites  time')
  for (const s of scores) {
    yield* Console.log(
      [
        s.id.padEnd(24),
        (s.pass ? 'yes' : 'NO').padEnd(5),
        (s.pageHit ? 'yes' : 'no').padEnd(5),
        (s.fileHit ? 'yes' : 'no').padEnd(5),
        percent(s.factRecall).padEnd(6),
        `${s.citations}`.padEnd(6),
        `${s.seconds.toFixed(1)}s`,
        s.error === null ? '' : `  error: ${s.error.slice(0, 80)}`,
        s.missingFacts.length === 0 ? '' : `  missing: ${s.missingFacts.join(', ')}`,
      ].join(' '),
    )
  }
  yield* Console.log(
    `\npassed ${summary.passed}/${summary.cases} · page hit ${percent(summary.pageHitRate)} · file hit ${percent(summary.fileHitRate)} · fact recall ${percent(summary.meanFactRecall)}`,
  )

  const stamp = DateTime.formatIso(yield* DateTime.now).replace(/[:.]/g, '-')
  yield* Effect.promise(() => mkdir(RESULTS_DIR, { recursive: true }))
  const report = { summary, results: results.map((r, i) => ({ ...r, testCase: r.testCase.id, score: scores[i] })) }
  const json = yield* encodeReport(report).pipe(Effect.orDie)
  yield* Effect.promise(() => writeFile(`${RESULTS_DIR}/${stamp}.json`, `${json}\n`))
  yield* Console.log(`Full report: ${RESULTS_DIR}/${stamp}.json`)
})

run.pipe(Effect.runPromise)
