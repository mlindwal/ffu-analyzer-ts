import { assert, describe, it } from '@effect/vitest'
import type { IngestFileStatus } from '#domain/Document'
import { statusLine } from './IngestStatus.ts'

const progress = (...statuses: ReadonlyArray<IngestFileStatus>) => ({
  jobId: 'job-1',
  total: statuses.length,
  files: statuses.map((status, i) => ({
    filename: `${i}.pdf`,
    status,
    error: status === 'failed' ? 'Unreadable' : null,
  })),
})

describe('statusLine', () => {
  it('speaks only when something needs attention', () => {
    assert.strictEqual(statusLine(null), 'No FFU yet. Use New project to choose its PDF files.')
    assert.strictEqual(statusLine(progress('done', 'processing', 'queued')), 'Processing… 1 of 3 files')
    assert.strictEqual(statusLine(progress('done', 'failed')), '1 of 2 files processed, 1 failed')
    // A finished FFU is counted next to the Documents heading instead.
    assert.isNull(statusLine(progress('done', 'done')))
  })
})
