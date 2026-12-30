// Timetable generation: backtracking search with forward checking.
// The hardest session (fewest legal places left) is placed first.
import { applyChanges, resolve, sessionList, sortSlots } from './timetable.js'
import { entryProblems, pairProblems, reviewChanges } from './validator.js'

function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function legalPlaces(session, data) {
  const out = []
  for (const day of data.days)
    for (const slot of data.slots)
      for (const room of data.rooms) {
        const r = resolve({ ...session, day, slotId: slot.id, roomId: room.id }, data)
        if (!entryProblems(r).length) out.push(r)
      }
  return out
}

function whyImpossible(session, data) {
  const { course, section, instructor } = resolve(session, data)
  const suitable = data.rooms.filter((r) => !course.lab || r.type === 'lab')
  if (!suitable.length) return course.lab ? 'No laboratory is registered.' : 'No classroom is registered.'
  if (section && !suitable.some((r) => r.capacity >= section.size))
    return `No suitable ${course.lab ? 'laboratory' : 'room'} seats ${section.size} students.`
  return `${instructor?.name ?? 'The instructor'} has no available slot.`
}

export function generateTimetable(data, { seed = 1, timeLimit = 1200 } = {}) {
  const rand = random(seed)
  const order = new Map(sortSlots(data.slots).map((s, i) => [s.id, i]))
  const failed = []
  const open = []
  for (const session of sessionList(data)) {
    const places = legalPlaces(session, data)
    if (places.length) open.push({ session, places })
    else failed.push({ session, reason: whyImpossible(session, data) })
  }

  // Soft preferences: spread a course over days, balance days, fit the room, avoid gaps.
  const cost = (p, placed) => {
    const position = order.get(p.slot.id)
    let score = position * 0.4 + (p.room.capacity - p.section.size) / 20 + rand() * 1.5
    if (!p.course.lab && p.room.type === 'lab') score += 6
    const today = placed.filter((q) => q.day === p.day && q.section === p.section)
    score += today.length * 1.2
    if (today.some((q) => q.course === p.course)) score += 25
    if (today.length) score += Math.min(...today.map((q) => Math.abs(order.get(q.slot.id) - position))) - 1
    return score
  }
  const ranked = (places, placed) =>
    places.map((p) => [cost(p, placed), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1])

  const deadline = Date.now() + timeLimit
  let best = []
  const search = (pending, placed) => {
    if (placed.length > best.length) best = placed
    if (!pending.length) return true
    const next = pending.reduce((a, b) => (b.places.length < a.places.length ? b : a))
    for (const place of ranked(next.places, placed)) {
      if (Date.now() > deadline) return false
      const rest = pending
        .filter((v) => v !== next)
        .map((v) => ({ ...v, places: v.places.filter((q) => !pairProblems(place, q).length) }))
      if (rest.every((v) => v.places.length) && search(rest, [...placed, place])) return true
    }
    return false
  }

  if (!search(open, [])) {
    // No complete answer: keep the best partial one and place whatever still fits.
    const done = new Set(best.map((p) => p.entry.id))
    for (const { session, places } of open) {
      if (done.has(session.id)) continue
      const fit = ranked(places, best).find((p) => best.every((q) => !pairProblems(p, q).length))
      if (fit) best = [...best, fit]
      else failed.push({ session, reason: 'Every permitted slot clashes with another class.' })
    }
  }
  return { entries: best.map((p) => p.entry), failed }
}

/** Free places for one session, nearest to its current day and time first. */
export function findAlternatives(id, entries, data, limit = 4) {
  const session = entries.find((e) => e.id === id) ?? sessionList(data).find((s) => s.id === id)
  if (!session) return []
  const others = entries.filter((e) => e.id !== id).map((e) => resolve(e, data))
  const seen = new Set()
  return legalPlaces(session, data)
    .filter((p) => others.every((q) => !pairProblems(p, q).length))
    .filter((p) => !(p.day === session.day && p.slot.id === session.slotId))
    .sort((a, b) => (b.room.id === session.roomId) - (a.room.id === session.roomId))
    .filter((p) => {
      const key = `${p.day}|${p.slot.id}`
      return seen.has(key) ? false : seen.add(key)
    })
    .sort((a, b) => (b.day === session.day) - (a.day === session.day))
    .slice(0, limit)
    .map((p) => p.entry)
}

/** Idle slots between classes for sections and instructors. Lower is better. */
export function gapScore(entries, data) {
  const order = new Map(sortSlots(data.slots).map((s, i) => [s.id, i]))
  const groups = new Map()
  let repeats = 0
  const courseDays = new Set()
  for (const e of entries) {
    const course = data.courses.find((c) => c.id === e.courseId)
    for (const who of [`s:${course.sectionId}`, `i:${e.instructorId}`]) {
      const key = `${who}|${e.day}`
      groups.set(key, [...(groups.get(key) ?? []), order.get(e.slotId)])
    }
    const cd = `${e.courseId}|${e.day}`
    if (courseDays.has(cd)) repeats++
    courseDays.add(cd)
  }
  let gaps = 0
  for (const list of groups.values()) {
    gaps += Math.max(...list) - Math.min(...list) + 1 - new Set(list).size
  }
  return { gaps, total: gaps + repeats * 3 }
}

/** Greedy search for a few single moves that shrink gaps. Every move is validated. */
export function suggestImprovements(entries, data, maxMoves = 3) {
  let current = entries
  const moves = new Map()
  for (let step = 0; step < maxMoves; step++) {
    let best = null
    let bestScore = gapScore(current, data).total
    for (const e of current) {
      for (const alt of findAlternatives(e.id, current, data, Infinity)) {
        const change = { id: e.id, day: alt.day, slotId: alt.slotId, roomId: alt.roomId }
        const next = applyChanges(current, [change], data)
        const score = gapScore(next, data).total
        if (score < bestScore && reviewChanges(current, [change], data).ok) {
          best = { change, next }
          bestScore = score
        }
      }
    }
    if (!best) break
    current = best.next
    moves.set(best.change.id, best.change)
  }
  return [...moves.values()]
}
