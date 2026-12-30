// The only place where scheduling constraints are defined. The generator, manual
// edits, drag and drop, and AI proposals are all checked by these functions.
import { applyChanges, overlaps, resolve, sessionList, slotKey, slotLabel } from './timetable.js'

const nameOf = (r) => `${r.course.code} (${r.course.sectionId})`

/** Rules that concern one entry on its own. */
export function entryProblems(r) {
  const missing = [
    !r.course && 'course',
    r.course && !r.section && 'section',
    !r.instructor && 'instructor',
    !r.room && 'classroom',
    !r.day && 'day',
    !r.slot && 'time slot',
  ].filter(Boolean)
  if (missing.length) {
    return [{ type: 'reference', message: `Session ${r.entry.id} has no valid ${missing.join(', ')}.` }]
  }

  const problems = []
  if (r.instructor.unavailable.includes(slotKey(r.day, r.slot.id))) {
    problems.push({
      type: 'availability',
      message: `${r.instructor.name} is not available on ${r.day} at ${slotLabel(r.slot)}.`,
    })
  }
  if (r.room.capacity < r.section.size) {
    problems.push({
      type: 'capacity',
      message: `${r.room.id} seats ${r.room.capacity}, but ${r.section.id} has ${r.section.size} students.`,
    })
  }
  if (r.course.lab && r.room.type !== 'lab') {
    problems.push({ type: 'roomType', message: `${nameOf(r)} needs a laboratory; ${r.room.id} is a lecture room.` })
  }
  return problems
}

/** Rules between two entries. Uses real times, so partly overlapping slots are caught. */
export function pairProblems(a, b) {
  if (!a.day || a.day !== b.day || !a.slot || !b.slot || !overlaps(a.slot, b.slot)) return []
  if (!a.course || !b.course) return []
  const when = `${a.day} at ${slotLabel(a.slot)}`
  const both = `${nameOf(a)} and ${nameOf(b)}`
  const problems = []
  if (a.instructor && a.instructor === b.instructor) {
    problems.push({ type: 'instructor', message: `${a.instructor.name} would teach ${both} on ${when}.` })
  }
  if (a.room && a.room === b.room) {
    problems.push({ type: 'room', message: `${a.room.id} is double-booked by ${both} on ${when}.` })
  }
  if (a.section && a.section === b.section) {
    problems.push({ type: 'section', message: `${a.section.id} would attend ${both} on ${when}.` })
  }
  return problems
}

/** All conflicts in a timetable: [{ type, message, entryIds }]. */
export function findConflicts(entries, data) {
  const rows = entries.map((e) => resolve(e, data))
  const out = []
  rows.forEach((r, i) => {
    entryProblems(r).forEach((p) => out.push({ ...p, entryIds: [r.entry.id] }))
    for (let j = i + 1; j < rows.length; j++) {
      pairProblems(r, rows[j]).forEach((p) => out.push({ ...p, entryIds: [r.entry.id, rows[j].entry.id] }))
    }
  })
  return out
}

/** A timetable is valid only with no conflicts and every required session placed. */
export function validateTimetable(entries, data) {
  const placed = new Set(entries.map((e) => e.id))
  const missing = sessionList(data).filter((s) => !placed.has(s.id))
  const conflicts = findConflicts(entries, data)
  return { conflicts, missing, valid: entries.length > 0 && !conflicts.length && !missing.length }
}

/**
 * Gate for every edit, manual or AI. Returns the would-be entries plus the
 * conflicts that involve a changed session. Accept only when ok is true.
 */
export function reviewChanges(entries, changes, data) {
  const known = new Set(sessionList(data).map((s) => s.id))
  const unknown = changes
    .filter((c) => !known.has(c.id))
    .map((c) => ({ type: 'reference', message: `Session "${c.id}" does not exist.`, entryIds: [c.id] }))
  const next = applyChanges(entries, changes, data)
  const touched = new Set(changes.map((c) => c.id))
  const conflicts = [
    ...unknown,
    ...findConflicts(next, data).filter((c) => c.entryIds.some((id) => touched.has(id))),
  ]
  return { ok: changes.length > 0 && conflicts.length === 0, conflicts, entries: next }
}
