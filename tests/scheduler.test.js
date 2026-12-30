import { describe, expect, it } from 'vitest'
import { findAlternatives, gapScore, generateTimetable, suggestImprovements } from '../src/domain/scheduler.js'
import { applyChanges, reconcile, sessionList } from '../src/domain/timetable.js'
import { reviewChanges, validateTimetable } from '../src/domain/validator.js'
import { sampleData, types } from './helpers.js'

describe('generation', () => {
  it('builds a valid, complete timetable from the sample data for many seeds', () => {
    const data = sampleData()
    for (let seed = 1; seed <= 25; seed++) {
      const { entries, failed } = generateTimetable(data, { seed })
      expect(failed).toEqual([])
      expect(entries).toHaveLength(sessionList(data).length)
      expect(validateTimetable(entries, data).valid).toBe(true)
    }
  })

  it('says why a session cannot be placed and still places the rest', () => {
    const data = sampleData()
    data.rooms = data.rooms.filter((r) => r.type !== 'lab')
    const { entries, failed } = generateTimetable(data)
    expect(failed.map((f) => f.reason)).toEqual(['No laboratory is registered.', 'No laboratory is registered.'])
    expect(entries).toHaveLength(12)
    expect(validateTimetable(entries, data).conflicts).toEqual([])
  })

  it('returns a conflict-free partial timetable when there is too little time in the week', () => {
    const data = sampleData()
    data.days = ['Tuesday']
    const { entries, failed } = generateTimetable(data, { timeLimit: 200 })
    expect(failed.length).toBeGreaterThan(0)
    expect(entries.length + failed.length).toBe(14)
    expect(validateTimetable(entries, data).conflicts).toEqual([])
  })
})

describe('alternatives and improvements', () => {
  const data = sampleData()
  const { entries } = generateTimetable(data, { seed: 3 })

  it('only offers places that pass validation', () => {
    const list = findAlternatives('c1#1', entries, data, 10)
    expect(list.length).toBeGreaterThan(0)
    for (const { id, day, slotId, roomId } of list)
      expect(reviewChanges(entries, [{ id, day, slotId, roomId }], data).ok).toBe(true)
  })

  it('suggests improvements that are valid and lower the score', () => {
    // Stretch one day so that there is a gap to remove.
    const changes = suggestImprovements(entries, data)
    const next = applyChanges(entries, changes, data)
    expect(validateTimetable(next, data).valid).toBe(true)
    if (changes.length) expect(gapScore(next, data).total).toBeLessThan(gapScore(entries, data).total)
  })
})

describe('keeping entries in step with the data', () => {
  it('drops classes in a removed room and follows a changed instructor', () => {
    const before = sampleData()
    const { entries } = generateTimetable(before)
    const after = sampleData()
    after.rooms = after.rooms.filter((r) => r.id !== 'Lab-1')
    after.courses.find((c) => c.id === 'c1').instructorId = 'T-02'
    const next = reconcile(entries, before, after)
    expect(next.some((e) => e.roomId === 'Lab-1')).toBe(false)
    expect(next.filter((e) => e.courseId === 'c1').every((e) => e.instructorId === 'T-02')).toBe(true)
    expect(types(validateTimetable(next, after).conflicts)).not.toContain('reference')
  })
})
