import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { App, AppMessage } from './App.ts'

const source = { documentId: 'd7', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }

const VIEWPORT = 'effect/ui/html/mediaQuery:"(max-width: 960px)"'
const ESCAPE = 'effect/ui/html/document:"keydown"'

describe('App', () => {
  it.effect('opens the viewer at a cited page and closes it', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source }))
      assert.deepStrictEqual(s.model.viewing, source)
      s.send(AppMessage.ClosedViewer())
      assert.deepStrictEqual([s.model.viewing, s.model.closing], [source, true])
      assert.include(s.subscriptions, 'closing-viewer')
      s.subscription('closing-viewer', AppMessage.FinishedClosingViewer())
      assert.deepStrictEqual([s.model.viewing, s.model.closing], [null, false])
      assert.notInclude(s.subscriptions, 'closing-viewer')
    }),
  )

  it.effect('reopens a viewer that is still closing', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source })).send(AppMessage.ClosedViewer())
      const next = { ...source, page: 5 }
      s.send(AppMessage.OpenedSource({ source: next }))
      assert.deepStrictEqual([s.model.viewing, s.model.closing], [next, false])
      assert.notInclude(s.subscriptions, 'closing-viewer')
    }),
  )

  it.effect('leaves the sidebar to the layout default until it is toggled', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      assert.include(s.subscriptions, VIEWPORT)
      assert.isNull(s.model.sidebarOpen)

      s.send(AppMessage.ToggledSidebar())
      assert.isFalse(s.model.sidebarOpen)
      s.send(AppMessage.ToggledSidebar())
      assert.isTrue(s.model.sidebarOpen)

      s.subscription(VIEWPORT, AppMessage.ChangedViewport({ narrow: true }))
      assert.deepStrictEqual([s.model.narrow, s.model.sidebarOpen], [true, null])
      s.send(AppMessage.ToggledSidebar())
      assert.isTrue(s.model.sidebarOpen)
    }),
  )

  it.effect('on a narrow screen, closes the sidebar with Escape or by opening a document', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.subscription(VIEWPORT, AppMessage.ChangedViewport({ narrow: true })).send(AppMessage.ToggledSidebar())
      assert.include(s.subscriptions, ESCAPE)
      s.subscription(ESCAPE, AppMessage.ClosedSidebar())
      assert.isFalse(s.model.sidebarOpen)
      assert.notInclude(s.subscriptions, ESCAPE)

      s.send(AppMessage.ToggledSidebar()).send(AppMessage.OpenedSource({ source }))
      assert.isFalse(s.model.sidebarOpen)
      assert.deepStrictEqual(s.model.viewing, source)
    }),
  )

  it.effect('on a narrow screen, closes the viewer sheet with Escape', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source }))
      assert.notInclude(s.subscriptions, ESCAPE)
      s.subscription(VIEWPORT, AppMessage.ChangedViewport({ narrow: true }))
      assert.include(s.subscriptions, ESCAPE)
      s.subscription(ESCAPE, AppMessage.ClosedViewer())
      assert.isTrue(s.model.closing)
      assert.notInclude(s.subscriptions, ESCAPE)
    }),
  )

  it.effect('keeps a wide sidebar open when a document is opened', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      s.send(AppMessage.OpenedSource({ source }))
      assert.isNull(s.model.sidebarOpen)
    }),
  )

  it.effect('opens the Quantities tab at a discipline, scrolling again when the same one is asked for twice', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(App, {})
      assert.strictEqual(s.model.tab, 'overview')
      s.send(AppMessage.OpenedQuantities({ key: '10.1-P' }))
      assert.deepStrictEqual([s.model.tab, s.model.focus], ['quantities', { key: '10.1-P', seq: 1 }])
      s.send(AppMessage.SelectedTab({ tab: 'overview' })).send(AppMessage.OpenedQuantities({ key: '10.1-P' }))
      assert.deepStrictEqual([s.model.tab, s.model.focus], ['quantities', { key: '10.1-P', seq: 2 }])
    }),
  )
})
