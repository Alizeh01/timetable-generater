import { describe, expect, it } from 'vitest'
import { projectError, recordErrors, removalBlock, slotError } from '../src/domain/records.js'
import { toCSV } from '../src/domain/storage.js'
import { at, sampleData } from './helpers.js'

const data = sampleData()

describe('record rules', () => {
  it('rejects bad input and duplicates', () => {
    expect(recordErrors('rooms', { id: 'r-101', capacity: 0, type: 'lecture' }, data)).toHaveProperty('id')
    expect(recordErrors('rooms', { id: 'R-9', capacity: 2.5, type: 'x' }, data)).toMatchObject({ capacity: expect.any(String), type: expect.any(String) })
    expect(recordErrors('courses', { ...data.courses[0], id: 'new' }, data)).toHaveProperty('code')
  })

  it('accepts an unchanged record when editing', () => {
    expect(recordErrors('courses', data.courses[0], data, 'c1')).toEqual({})
  })

  it('blocks removing an instructor who still has courses', () => {
    expect(removalBlock('instructors', 'T-01', data)).toContain('SCD (BSCS-5A)')
    expect(removalBlock('rooms', 'R-101', data)).toBeNull()
  })

  it('checks slot times', () => {
    expect(slotError({ start: '11:00', end: '10:00' }, [])).toContain('after')
    expect(slotError({ start: '09:00', end: '10:00' }, data.slots)).toContain('exists')
  })

  it('checks imported files', () => {
    expect(projectError({ data, entries: [] })).toBeNull()
    expect(projectError({ hello: 1 })).toContain('not a timetable')
    expect(projectError({ data: { ...data, rooms: [{ id: 'X' }] }, entries: [] })).toContain('rooms')
  })
})

describe('CSV export', () => {
  it('writes readable rows in day order and neutralises formulas', () => {
    const d = sampleData()
    d.courses[0].title = '=cmd "x"'
    const lines = toCSV([at('c5#1', 'Tuesday', 's1', 'R-102', 'T-01'), at('c1#1', 'Monday', 's2', 'R-101', 'T-01')], d).split('\r\n')
    expect(lines[1]).toBe(`"Monday","10:00","11:00","SCD","'=cmd ""x""","BSCS-5A","Dr. Ayesha Khan","R-101"`)
    expect(lines[2]).toContain('"Tuesday"')
  })
})
