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
      s.send(AppMessage.ClosedViewer())
      assert.isNull(s.model.viewing)
    }),
  )
})
