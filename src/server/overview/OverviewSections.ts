import { Context, Effect, Layer } from 'effect'
import type { OverviewSection } from '#domain/DocumentRoles'
import { internal } from '../../../convex/_generated/api.js'
import { ActionCtx } from '../convex/ConvexCtx.ts'
import { withWriteRetry } from '../convex/writeRetry.ts'
import type { JobId } from '../documents/DocumentStore.ts'

export interface SectionRun {
  readonly jobId: JobId
  readonly section: OverviewSection
  readonly run: number
}

export type SectionOutcome =
  | { readonly status: 'done'; readonly content: string; readonly dropped: number }
  | { readonly status: 'failed'; readonly error: string }

export class OverviewSections extends Context.Service<
  OverviewSections,
  {
    begin(run: SectionRun): Effect.Effect<boolean>
    finish(run: SectionRun, outcome: SectionOutcome): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/server/overview/OverviewSections') {
  static readonly layer: Layer.Layer<OverviewSections, never, ActionCtx> = Layer.effect(
    OverviewSections,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx
      return OverviewSections.of({
        begin: (run) => withWriteRetry((): Promise<boolean> => ctx.runMutation(internal.overview.beginSection, run)),
        finish: (run, outcome) =>
          withWriteRetry(
            (): Promise<null> =>
              ctx.runMutation(internal.overview.finishSection, {
                ...run,
                status: outcome.status,
                content: outcome.status === 'done' ? outcome.content : null,
                dropped: outcome.status === 'done' ? outcome.dropped : 0,
                error: outcome.status === 'failed' ? outcome.error : null,
              }),
          ).pipe(Effect.asVoid),
      })
    }),
  )

  static readonly layerMemory = (options: {
    readonly current: boolean
  }): Layer.Layer<OverviewSections | OverviewSectionsMemory> =>
    Layer.effect(
      OverviewSections,
      Effect.gen(function* () {
        const memory = yield* OverviewSectionsMemory
        return OverviewSections.of({
          begin: (run) =>
            Effect.sync(() => {
              memory.begun.push(run)
              return options.current
            }),
          finish: (run, outcome) =>
            Effect.sync(() => {
              memory.finished.push([run, outcome])
            }),
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(OverviewSectionsMemory, () => ({ begun: [], finished: [] }))))
}

export class OverviewSectionsMemory extends Context.Service<
  OverviewSectionsMemory,
  { readonly begun: Array<SectionRun>; readonly finished: Array<readonly [SectionRun, SectionOutcome]> }
>()('ffu-analyzer-ts/server/overview/OverviewSections/OverviewSectionsMemory') {}
