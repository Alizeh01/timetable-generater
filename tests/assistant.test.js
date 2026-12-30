import { describe, expect, it } from 'vitest'
import { interpret } from '../src/ai/interpreter.js'
import { buildManualPrompt, parseManualReply } from '../src/ai/prompt.js'
import { reviewChanges } from '../src/domain/validator.js'
import { at, sampleData } from './helpers.js'

const data = sampleData()
const entries = [
  at('c1#1', 'Monday', 's1', 'R-101', 'T-01'),
  at('c1#2', 'Wednesday', 's5', 'R-101', 'T-01'),
  at('c2#1', 'Thursday', 's1', 'Lab-1', 'T-04'),
  at('c5#1', 'Tuesday', 's1', 'R-102', 'T-01'),
]
const slot = (id) => data.slots.find((s) => s.id === id)

describe('offline command interpreter', () => {
  it('moves a lecture to a free morning slot', () => {
    const { changes } = interpret('Move the SCD lecture of BSCS-5A to Tuesday morning', entries, data)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ id: 'c1#1', day: 'Tuesday' })
    expect(slot(changes[0].slotId).start < '12:00').toBe(true)
    expect(changes[0].slotId).not.toBe('s1') // the instructor is busy then
    expect(reviewChanges(entries, changes, data).ok).toBe(true)
  })

  it('uses the source day to choose the session', () => {
    const { changes } = interpret('Move SCD BSCS-5A from Wednesday to Thursday at 2pm', entries, data)
    expect(changes[0]).toMatchObject({ id: 'c1#2', day: 'Thursday', slotId: 's5' })
  })

  it('tells the lab course from the lecture and changes the instructor', () => {
    const { changes } = interpret('Assign the SCD Lab for BSCS-5A to Bilal', entries, data)
    expect(changes[0]).toMatchObject({ id: 'c2#1', instructorId: 'T-02', day: 'Thursday', slotId: 's1' })
  })

  it('returns a rule-breaking request as a proposal that validation blocks', () => {
    const { changes } = interpret('Move SCD BSCS-5A to R-102', entries, data)
    const review = reviewChanges(entries, changes, data)
    expect(review.ok).toBe(false)
    expect(review.conflicts[0].type).toBe('capacity')
  })

  it('asks for the section when the course is ambiguous, and for a course when none is named', () => {
    expect(interpret('Move SCD to Friday', entries, data)).toMatchObject({ changes: [], reply: expect.stringContaining('BSCS-5B') })
    expect(interpret('make it nicer please', entries, data).changes).toEqual([])
  })
})

describe('copy-and-paste workflow', () => {
  it('puts the data and the request into the prompt', () => {
    const prompt = buildManualPrompt('Free up Friday', entries, data)
    expect(prompt).toContain('Free up Friday')
    expect(prompt).toContain('"id":"c1#1"')
  })

  it('reads JSON wrapped in other text, and an invalid suggestion is still blocked', () => {
    const p = parseManualReply('Sure!\n```json\n{"reply":"ok","changes":[{"id":"c5#1","day":"Monday","slotId":"s1"}]}\n```')
    expect(p.changes[0].roomId).toBeNull()
    expect(reviewChanges(entries, p.changes, data).ok).toBe(false)
  })

  it('rejects text without usable JSON', () => {
    expect(() => parseManualReply('I cannot help')).toThrow('No JSON')
    expect(() => parseManualReply('{"changes":"none"}')).toThrow('expected format')
  })
})

it('offers a free place on the requested day when the request itself is blocked', () => {
  const { reply } = interpret('Move SCD BSCS-5B to Monday at 9', entries, data)
  expect(reply).toMatch(/breaks a scheduling rule\. Monday at/)
})
