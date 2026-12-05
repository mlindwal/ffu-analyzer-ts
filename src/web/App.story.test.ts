import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { App, AppMessage } from './App.ts'

const source = { documentId: 'd7', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }

describe('App', () => {
  it.effect('opens the viewer at a cited page and closes it', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source }))
      assert.deepStrictEqual(s.model.viewing, source)
      // Closing animates first; the viewer stays until the animation is over.
      s.send(AppMessage.ClosedViewer())
      assert.deepStrictEqual(s.model, { viewing: source, closing: true })
      assert.deepStrictEqual(s.subscriptions, ['closing-viewer'])
      s.subscription('closing-viewer', AppMessage.FinishedClosingViewer())
      assert.deepStrictEqual(s.model, { viewing: null, closing: false })
      assert.deepStrictEqual(s.subscriptions, [])
    }),
  )

  it.effect('reopens a viewer that is still closing', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source })).send(AppMessage.ClosedViewer())
      const next = { ...source, page: 5 }
      s.send(AppMessage.OpenedSource({ source: next }))
      assert.deepStrictEqual(s.model, { viewing: next, closing: false })
      assert.deepStrictEqual(s.subscriptions, [])
    }),
  )
})
