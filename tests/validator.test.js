import { describe, expect, it } from 'vitest'
import { findConflicts, reviewChanges, validateTimetable } from '../src/domain/validator.js'
import { at, sampleData, types } from './helpers.js'

describe('scheduling constraints', () => {
  it('rejects one instructor in two classes at the same time', () => {
    const c = findConflicts([at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c5#1', 'Tuesday', 's1', 'R-102', 'T-01')], sampleData())
    expect(types(c)).toEqual(['instructor'])
    expect(c[0].entryIds).toEqual(['c1#1', 'c5#1'])
  })

  it('rejects one classroom hosting two classes at the same time', () => {
    const c = findConflicts([at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c7#1', 'Tuesday', 's1', 'R-101', 'T-02')], sampleData())
    expect(types(c)).toEqual(['room'])
  })

  it('rejects one section attending two classes at the same time', () => {
    const c = findConflicts([at('c5#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c7#1', 'Tuesday', 's1', 'R-102', 'T-02')], sampleData())
    expect(types(c)).toEqual(['section'])
  })

  it('allows the same instructor, room and section at different times', () => {
    expect(findConflicts([at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c1#2', 'Tuesday', 's2', 'R-101', 'T-01')], sampleData())).toEqual([])
  })

  it('detects slots that only partly overlap', () => {
    const data = sampleData()
    data.slots.push({ id: 'long', start: '09:30', end: '11:30' })
    const c = findConflicts([at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c5#1', 'Tuesday', 'long', 'R-102', 'T-01')], data)
    expect(types(c)).toEqual(['instructor'])
  })

  it('rejects a slot where the instructor is unavailable', () => {
    expect(types(findConflicts([at('c3#1', 'Monday', 's1', 'R-101', 'T-02')], sampleData()))).toEqual(['availability'])
  })

  it('rejects a room that is too small', () => {
    expect(types(findConflicts([at('c1#1', 'Tuesday', 's1', 'R-102', 'T-01')], sampleData()))).toEqual(['capacity'])
  })

  it('rejects a laboratory course in a lecture room', () => {
    expect(types(findConflicts([at('c2#1', 'Tuesday', 's1', 'R-101', 'T-04')], sampleData()))).toEqual(['roomType'])
  })

  it('reports an entry that points to a missing room', () => {
    expect(types(findConflicts([at('c1#1', 'Tuesday', 's1', 'R-999', 'T-01')], sampleData()))).toEqual(['reference'])
  })

  it('does not call an incomplete timetable valid', () => {
    const r = validateTimetable([at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01')], sampleData())
    expect(r.conflicts).toEqual([])
    expect(r.valid).toBe(false)
    expect(r.missing).toHaveLength(13)
  })
})

describe('reviewing edits', () => {
  const entries = [at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c5#1', 'Tuesday', 's2', 'R-102', 'T-01')]

  it('rejects an invalid manual edit with a message and leaves the timetable alone', () => {
    const before = structuredClone(entries)
    const r = reviewChanges(entries, [{ id: 'c5#1', slotId: 's1' }], sampleData())
    expect(r.ok).toBe(false)
    expect(r.conflicts[0].message).toContain('Dr. Ayesha Khan would teach')
    expect(entries).toEqual(before)
  })

  it('accepts a valid edit', () => {
    const r = reviewChanges(entries, [{ id: 'c5#1', day: 'Thursday' }], sampleData())
    expect(r.ok).toBe(true)
    expect(r.entries.find((e) => e.id === 'c5#1').day).toBe('Thursday')
  })

  it('accepts a swap that is only valid when both moves happen together', () => {
    const r = reviewChanges(entries, [{ id: 'c1#1', slotId: 's2' }, { id: 'c5#1', slotId: 's1' }], sampleData())
    expect(r.ok).toBe(true)
  })

  it('rejects unknown sessions and empty proposals', () => {
    expect(reviewChanges(entries, [{ id: 'zz#1', day: 'Monday' }], sampleData()).ok).toBe(false)
    expect(reviewChanges(entries, [], sampleData()).ok).toBe(false)
  })
})
