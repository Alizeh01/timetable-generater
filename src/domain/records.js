// Input rules for courses, instructors, rooms, sections, days and slots.
import { overlaps, toMinutes } from './timetable.js'

const blank = (v) => !String(v ?? '').trim()
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
const wholeBetween = (v, min, max) => Number.isInteger(v) && v >= min && v <= max

/** Returns { field: message }; empty when the record is acceptable. */
export function recordErrors(kind, record, data, originalId = null) {
  const e = {}
  const others = data[kind].filter((r) => r.id !== originalId)
  if (kind !== 'courses') {
    if (blank(record.id)) e.id = 'Enter an ID.'
    else if (others.some((r) => same(r.id, record.id))) e.id = `${record.id} is already registered.`
  }
  if (kind === 'courses') {
    if (blank(record.code)) e.code = 'Enter a course code.'
    if (blank(record.title)) e.title = 'Enter a title.'
    if (!wholeBetween(record.sessions, 1, 10)) e.sessions = 'Enter a whole number from 1 to 10.'
    if (!data.instructors.some((i) => i.id === record.instructorId)) e.instructorId = 'Choose an instructor.'
    if (!data.sections.some((s) => s.id === record.sectionId)) e.sectionId = 'Choose a section.'
    if (!e.code && others.some((c) => same(c.code, record.code) && c.sectionId === record.sectionId))
      e.code = `${record.code} already exists for ${record.sectionId}.`
  }
  if (kind === 'instructors' && blank(record.name)) e.name = 'Enter a name.'
  if (kind === 'rooms') {
    if (!wholeBetween(record.capacity, 1, 1000)) e.capacity = 'Enter a whole number from 1 to 1000.'
    if (!['lecture', 'lab'].includes(record.type)) e.type = 'Choose a room type.'
  }
  if (kind === 'sections' && !wholeBetween(record.size, 1, 1000)) e.size = 'Enter a whole number from 1 to 1000.'
  return e
}

/** Why a record cannot be removed yet, or null. */
export function removalBlock(kind, id, data) {
  const key = { instructors: 'instructorId', sections: 'sectionId' }[kind]
  const users = key ? data.courses.filter((c) => c[key] === id) : []
  if (!users.length) return null
  return `${id} is used by ${users.map((c) => `${c.code} (${c.sectionId})`).join(', ')}. Reassign or remove those courses first.`
}

export function slotError(slot, slots) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!time.test(slot.start) || !time.test(slot.end)) return 'Enter a start and an end time.'
  if (toMinutes(slot.start) >= toMinutes(slot.end)) return 'The end time must be after the start time.'
  if (slots.some((s) => s.start === slot.start && s.end === slot.end)) return 'That slot already exists.'
  return null
}

export const overlapsExisting = (slot, slots) => slots.some((s) => overlaps(s, slot))

/** Check a saved or imported file before trusting it. Returns an error message or null. */
export function projectError(p) {
  const d = p?.data
  const lists = ['days', 'slots', 'instructors', 'rooms', 'sections', 'courses']
  if (!d || lists.some((k) => !Array.isArray(d[k])) || !Array.isArray(p.entries))
    return 'This file is not a timetable project.'
  if (!d.days.every((x) => typeof x === 'string' && x) || new Set(d.days).size !== d.days.length)
    return 'The working days are not valid.'
  if (d.slots.some((s, i) => typeof s?.id !== 'string' || slotError(s, d.slots.slice(0, i))))
    return 'The time slots are not valid.'
  if (new Set(d.slots.map((s) => s.id)).size !== d.slots.length) return 'Two time slots share an ID.'
  for (const kind of ['instructors', 'rooms', 'sections', 'courses']) {
    const seen = new Set()
    for (const r of d[kind]) {
      if (!r || typeof r.id !== 'string' || !r.id || seen.has(r.id)) return `A record in ${kind} has a missing or repeated ID.`
      seen.add(r.id)
      if (kind === 'instructors' && !Array.isArray(r.unavailable)) return `Instructor ${r.id} has no availability list.`
      const first = Object.values(recordErrors(kind, r, d, r.id))[0]
      if (first) return `Problem in ${kind}, ${r.id}: ${first}`
    }
  }
  const ids = p.entries.map((e) => e?.id)
  if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length)
    return 'The timetable entries are not valid.'
  return null
}
