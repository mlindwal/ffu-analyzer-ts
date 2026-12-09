import { assert, describe, it } from '@effect/vitest'
import type { Milestone, OverviewView } from '#domain/Overview'
import { overviewCases, scoreOverview } from './overview.ts'

const AF = '09.1 AF Ekalunds Industriområde.pdf'
const at = (page: number, filename = AF) => ({ documentId: 'doc', filename, page, quote: 'quote' })
const completion = (date: string, page: number): Milestone => ({
  kind: 'completion',
  label: 'Completion',
  date,
  when: `senast ${date}`,
  changedBy: null,
  source: at(page),
})

const viewWith = (milestones: ReadonlyArray<Milestone>): OverviewView => ({
  jobId: 'job',
  project: { status: 'missing', error: null, dropped: 0, facts: null },
  timeline: { status: 'done', error: null, dropped: 0, facts: { milestones } },
  quantities: { status: 'missing', error: null, dropped: 0, facts: null },
})

const completionCase = overviewCases.find((c) => c.id === 'completion')

describe('scoreOverview', () => {
  it('passes a fact stated with the expected value and cited at an expected page', () => {
    if (completionCase === undefined) return assert.fail('no completion case')
    assert.isTrue(scoreOverview(viewWith([completion('2027-05-21', 29)]), completionCase).pass)
  })

  it('fails a wrong value, a right value cited elsewhere and a missing section, and shows what was found', () => {
    if (completionCase === undefined) return assert.fail('no completion case')
    assert.deepStrictEqual(scoreOverview(viewWith([completion('2027-06-30', 29)]), completionCase), {
      id: 'completion',
      pass: false,
      found: `2027-06-30 senast 2027-06-30 (${AF} p. 29)`,
    })
    assert.isFalse(scoreOverview(viewWith([completion('2027-05-21', 30)]), completionCase).pass)
    assert.isFalse(scoreOverview(viewWith([]), completionCase).pass)
  })
})
