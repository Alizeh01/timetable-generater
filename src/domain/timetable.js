// Core timetable model. No React and no AI code in this folder.
//
// entry = { id, courseId, instructorId, roomId, day, slotId }
// An entry id is "<courseId>#<n>", so every weekly session has a stable identity
// whether or not it has been placed on the timetable yet.

export const toMinutes = (time) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export const overlaps = (a, b) =>
  toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end)

export const slotLabel = (slot) => `${slot.start}–${slot.end}`
export const slotKey = (day, slotId) => `${day}|${slotId}`
export const sortSlots = (slots) =>
  [...slots].sort((a, b) => toMinutes(a.start) - toMinutes(b.start) || toMinutes(a.end) - toMinutes(b.end))

/** Every weekly session the courses ask for. */
export const sessionList = (data) =>
  data.courses.flatMap((c) =>
    Array.from({ length: c.sessions }, (_, i) => ({
      id: `${c.id}#${i + 1}`,
      courseId: c.id,
      instructorId: c.instructorId,
    })),
  )

/** Join an entry with the records it points to. Missing records stay undefined. */
export function resolve(entry, data) {
  const course = data.courses.find((c) => c.id === entry.courseId)
  return {
    entry,
    course,
    section: course && data.sections.find((s) => s.id === course.sectionId),
    instructor: data.instructors.find((i) => i.id === entry.instructorId),
    room: data.rooms.find((r) => r.id === entry.roomId),
    slot: data.slots.find((s) => s.id === entry.slotId),
    day: data.days.includes(entry.day) ? entry.day : undefined,
  }
}

/**
 * Apply structured changes: [{ id, day?, slotId?, roomId?, instructorId? }].
 * Null or missing fields keep their value. An id with no entry yet places that session.
 * This does not validate; callers use reviewChanges() in validator.js.
 */
export function applyChanges(entries, changes, data) {
  const byId = new Map(entries.map((e) => [e.id, e]))
  const sessions = new Map(sessionList(data).map((s) => [s.id, s]))
  for (const { id, ...fields } of changes) {
    const base = byId.get(id) ?? sessions.get(id)
    if (!base) continue
    const next = { ...base }
    for (const key of ['day', 'slotId', 'roomId', 'instructorId']) {
      if (fields[key] != null) next[key] = fields[key]
    }
    byId.set(id, next)
  }
  return [...byId.values()]
}

/** Keep entries in step after courses, rooms, days or slots were edited. */
export function reconcile(entries, before, after) {
  const wanted = new Set(sessionList(after).map((s) => s.id))
  return entries
    .filter((e) => wanted.has(e.id))
    .map((e) => {
      const old = before.courses.find((c) => c.id === e.courseId)
      const now = after.courses.find((c) => c.id === e.courseId)
      const follows = old && old.instructorId !== now.instructorId && e.instructorId === old.instructorId
      return follows ? { ...e, instructorId: now.instructorId } : e
    })
    .filter((e) => {
      const r = resolve(e, after)
      return r.course && r.instructor && r.room && r.slot && r.day
    })
}
