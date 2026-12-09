'use node'
import { v } from 'convex/values'
import { Layer } from 'effect'
import { OpenAiLanguageModelLive } from '#server/ai/OpenAi'
import { runAction } from '#server/convex/run'
import { DocumentStore } from '#server/documents/DocumentStore'
import { Overview } from '#server/overview/Overview'
import { OverviewExtractor } from '#server/overview/OverviewExtractor'
import { OverviewSections } from '#server/overview/OverviewSections'
import { internalAction } from './_generated/server.js'
import { overviewSection } from './validators.ts'

const OverviewLive = Overview.layer.pipe(
  Layer.provide([
    DocumentStore.layer,
    OverviewSections.layer,
    OverviewExtractor.layer.pipe(Layer.provide(OpenAiLanguageModelLive)),
  ]),
)

export const generateSection = internalAction({
  args: { jobId: v.id('ingestJobs'), section: overviewSection, run: v.number() },
  handler: (ctx, run): Promise<void> =>
    runAction(
      ctx,
      Overview.use((overview) => overview.generate(run)),
      OverviewLive,
    ),
})
