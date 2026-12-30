// Offline command interpreter. This is rule-based text matching, NOT an AI model.
// It returns the same { reply, changes } shape as the AI sources.
import { applyChanges, sessionList, sortSlots, toMinutes } from '../domain/timetable.js'
import { findAlternatives, gapScore, suggestImprovements } from '../domain/scheduler.js'
import { reviewChanges } from '../domain/validator.js'

const norm = (s) => ` ${s.toLowerCase().replace(/[^a-z0-9:]+/g, ' ').trim()} `
const has = (text, phrase) => text.includes(norm(phrase))
const cut = (text, phrase) => text.replaceAll(norm(phrase), ' ')

function matchCourse(text, data) {
  const lab = has(text, 'lab')
  const lecture = has(text, 'lecture')
  const scored = data.courses.map((c) => {
    let score = 0
    if (has(text, c.code)) score += 10 + c.code.length
    if (has(text, c.title)) score += 20
    if (score && lab && c.lab) score += 5
    if (score && lecture && !c.lab) score += 5
    return { c, score }
  })
  const top = Math.max(0, ...scored.map((s) => s.score))
  return top ? scored.filter((s) => s.score === top).map((s) => s.c) : []
}

function readTime(text) {
  const m = text.match(/ (\d{1,2})(?::(\d{2}))? ?(am|pm)? /)
  if (!m) return null
  let h = Number(m[1])
  if (m[3] === 'pm' && h < 12) h += 12
  else if (m[3] === 'am' && h === 12) h = 0
  else if (!m[3] && h < 8) h += 12 // "at 2" means the afternoon
  return h * 60 + Number(m[2] ?? 0)
}

const readDay = (text, data) => data.days.find((d) => has(text, d) || has(text, `${d}s`) || has(text, `${d} s`))

export function interpret(message, entries, data) {
  let text = norm(message)
  const none = (reply) => ({ reply, changes: [] })

  if (/ (gap|gaps|optimi[sz]e|improve|compact) /.test(text)) {
    const changes = suggestImprovements(entries, data)
    if (!changes.length) return none('I found no single move that would reduce the gaps.')
    const before = gapScore(entries, data).gaps
    const after = gapScore(applyChanges(entries, changes, data), data).gaps
    return { reply: `These moves cut idle slots from ${before} to ${after}.`, changes }
  }

  const room = data.rooms.find((r) => has(text, r.id))
  if (room) text = cut(text, room.id)
  const section = data.sections.find((s) => has(text, s.id))
  if (section) text = cut(text, section.id)

  let courses = matchCourse(text, data)
  if (section) courses = courses.filter((c) => c.sectionId === section.id)
  if (!courses.length) return none('Which course? Use its code, for example “Move the SCD lecture to Tuesday morning”.')
  if (courses.length > 1)
    return none(`${courses[0].code} is taught to ${courses.map((c) => c.sectionId).join(' and ')}. Add the section to your request.`)
  const course = courses[0]
  text = cut(cut(text, course.title), course.code)

  // "from Monday", or a day before the last "to", says which session to move.
  let sourceDay
  const from = data.days.find((d) => has(text, `from ${d}`))
  if (from) {
    sourceDay = from
    text = cut(text, `from ${from}`)
  }
  const at = text.lastIndexOf(' to ')
  const target = at < 0 ? text : text.slice(at + 3)
  if (at >= 0) sourceDay ??= readDay(text.slice(0, at + 1), data)

  const day = readDay(target, data)
  const time = readTime(target)
  const half = / morning /.test(target) ? 'am' : / (afternoon|evening) /.test(target) ? 'pm' : null
  const instructor = data.instructors.find((i) =>
    norm(i.name).trim().split(' ').some((w) => w.length > 2 && has(target, w)),
  )
  if (!day && time == null && !half && !room && !instructor)
    return none(`Where should ${course.code} go? Name a day, a time, a classroom or an instructor.`)

  let slots = sortSlots(data.slots)
  if (time != null) slots = slots.filter((s) => toMinutes(s.start) <= time && time < toMinutes(s.end))
  if (half) slots = slots.filter((s) => (toMinutes(s.start) < 720) === (half === 'am'))
  if (!slots.length) return none('No configured time slot matches that time.')

  const placed = entries.filter((e) => e.courseId === course.id)
  let sessions = placed.length ? placed : sessionList(data).filter((s) => s.courseId === course.id)
  if (sourceDay) sessions = sessions.filter((s) => s.day === sourceDay)
  if (!sessions.length) return none(`${course.code} (${course.sectionId}) has no class on ${sourceDay}.`)

  let firstBlocked = null
  for (const s of sessions) {
    const days = day ? [day] : s.day ? [s.day] : data.days
    const keepSlot = time == null && !half && s.slotId
    const order = keepSlot ? [...slots].sort((a, b) => (b.id === s.slotId) - (a.id === s.slotId)) : slots
    const tryDaySlots = keepSlot && !day ? order.slice(0, 1) : order
    const rooms = room ? [room] : [...data.rooms].sort((a, b) => (b.id === s.roomId) - (a.id === s.roomId))
    for (const d of days)
      for (const slot of tryDaySlots)
        for (const r of rooms) {
          const change = { id: s.id, day: d, slotId: slot.id, roomId: r.id }
          if (instructor) change.instructorId = instructor.id
          const same = d === s.day && slot.id === s.slotId && r.id === s.roomId && (!instructor || instructor.id === s.instructorId)
          if (same) continue
          if (reviewChanges(entries, [change], data).ok)
            return { reply: `I can make that change to ${course.code} (${course.sectionId}).`, changes: [change] }
          firstBlocked ??= change
        }
  }
  if (!firstBlocked) return none(`${course.code} (${course.sectionId}) is already there.`)
  const free = findAlternatives(firstBlocked.id, entries, data, Infinity)
  const alt = free.find((f) => f.day === firstBlocked.day) ?? free[0]
  const altSlot = alt && data.slots.find((x) => x.id === alt.slotId)
  return {
    reply: `That request breaks a scheduling rule.${alt ? ` ${alt.day} at ${altSlot.start} in ${alt.roomId} is free instead.` : ''}`,
    changes: [firstBlocked],
  }
}
