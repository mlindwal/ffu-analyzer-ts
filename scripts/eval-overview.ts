import { ConvexHttpClient } from 'convex/browser'
import { Config, Console, Effect, Schedule, Schema } from 'effect'
import { OverviewSection } from '#domain/DocumentRoles'
import type { OverviewView } from '#domain/Overview'
import { api } from '../convex/_generated/api.js'
import { overviewCases, scoreOverview } from '../evals/overview.ts'

class EvalCallFailed extends Schema.TaggedError<EvalCallFailed>()('EvalCallFailed', { message: Schema.String }) {}
class StillGenerating extends Schema.TaggedError<StillGenerating>()('StillGenerating', {}) {}

const POLL = Schedule.spaced('5 seconds')
const MAX_POLLS = 60

const working = (view: OverviewView) =>
  [view.project.status, view.timeline.status, view.quantities.status].some(
    (status) => status === 'queued' || status === 'running',
  )

const run = Effect.gen(function* () {
  const url = yield* Config.String('CONVEX_URL').pipe(Config.orElse(() => Config.String('VITE_CONVEX_URL')))
  const convex = new ConvexHttpClient(url)
  const call = <A>(f: () => Promise<A>) =>
    Effect.tryPromise({ try: f, catch: (cause) => new EvalCallFailed({ message: String(cause) }) })

  if (process.argv.includes('--generate')) {
    yield* call(() => convex.mutation(api.overview.generate, { sections: [] }))
    yield* Console.log('Generating the overview…')
  }
  const view = yield* call(() => convex.query(api.overview.get, {})).pipe(
    Effect.flatMap((current) =>
      current !== null && working(current) ? Effect.fail(new StillGenerating()) : Effect.succeed(current),
    ),
    Effect.retry({ schedule: POLL, times: MAX_POLLS, while: (error) => error._tag === 'StillGenerating' }),
  )
  if (view === null) return yield* Console.error('No documents processed on this deployment. Run `npm run seed` first.')

  const scores = overviewCases.map((testCase) => scoreOverview(view, testCase))
  const passed = scores.filter((s) => s.pass).length
  yield* Console.log(
    [
      `\n${OverviewSection.literals.map((section) => `${section}: ${view[section].status} (${view[section].dropped} dropped)`).join(' · ')}`,
      '\ncase                     pass  found',
      ...scores.map((s) => `${s.id.padEnd(24)} ${(s.pass ? 'yes' : 'NO').padEnd(5)} ${s.found ?? '—'}`),
      `\npassed ${passed}/${scores.length}`,
    ].join('\n'),
  )
  if (passed < scores.length) process.exitCode = 1
})

run.pipe(Effect.runPromise)
