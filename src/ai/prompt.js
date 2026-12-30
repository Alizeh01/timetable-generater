// Shared by the Groq source and the copy-and-paste workflow.
import { z } from 'zod'
import { sessionList, slotKey } from '../domain/timetable.js'

export const ProposalSchema = z.object({
  reply: z.string(),
  changes: z.array(
    z.object({
      id: z.string(),
      day: z.string().nullable(),
      slotId: z.string().nullable(),
      roomId: z.string().nullable(),
      instructorId: z.string().nullable(),
    }),
  ),
})

export const SYSTEM = `You help a university coordinator edit a weekly timetable. You only propose changes; the application validates them and the coordinator confirms them.

Rules for a valid timetable:
- An instructor, a classroom and a student section can each be in only one class at a time. Compare slot start and end times, because slots may partly overlap.
- An instructor cannot teach in a slot listed in their "unavailable" list (format "Day|slotId").
- Room capacity must be at least the section size.
- A course with "lab": true needs a room of type "lab".

In "changes", list only sessions that should change, using the exact session id, day, slotId, roomId and instructorId values from the data. Use null for a field that stays the same. A session whose day is null is not placed yet; to place it, give day, slotId and roomId. If the request is unclear or cannot be done within the rules, return an empty "changes" list and explain why in "reply". Keep "reply" to one or two plain sentences, and refer to courses by code and section, and to slots by time, never by internal ids. Write "reply" in the language of the request. If the request is in Roman Urdu, use only Latin letters. "reply" is shown before the coordinator has accepted anything, so describe a suggestion in the future or conditional: "I suggest moving SCD to Tuesday at 10:00" or "Meri tajweez hai ke SCD ko Tuesday 10:00 par rakha jaye", never "Moved" or "kar diya gaya hai".`

export function buildRequest(message, entries, data) {
  const placed = new Map(entries.map((e) => [e.id, e]))
  const context = {
    days: data.days,
    slots: data.slots,
    rooms: data.rooms,
    sections: data.sections,
    instructors: data.instructors.map((i) => ({
      ...i,
      unavailable: i.unavailable.filter((k) => data.days.some((d) => data.slots.some((s) => slotKey(d, s.id) === k))),
    })),
    courses: data.courses,
    sessions: sessionList(data).map((s) => {
      const e = placed.get(s.id)
      return {
        id: s.id,
        courseId: s.courseId,
        instructorId: e?.instructorId ?? s.instructorId,
        day: e?.day ?? null,
        slotId: e?.slotId ?? null,
        roomId: e?.roomId ?? null,
      }
    }),
  }
  return `<timetable>\n${JSON.stringify(context)}\n</timetable>\n\n<request>\n${message}\n</request>`
}

/** One prompt to paste into any AI chat tool. */
export const buildManualPrompt = (message, entries, data) =>
  `${SYSTEM}\n\nAnswer with JSON only, in this shape:\n{"reply": "...", "changes": [{"id": "...", "day": null, "slotId": null, "roomId": null, "instructorId": null}]}\n\n${buildRequest(message, entries, data)}`

/** Read a pasted AI answer. Throws an Error with a readable message. */
export function parseManualReply(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  let raw
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('No JSON found in the pasted answer. Paste the full reply from the AI tool.')
  }
  const fields = { day: null, slotId: null, roomId: null, instructorId: null }
  const result = ProposalSchema.safeParse({
    reply: raw?.reply ?? '',
    changes: Array.isArray(raw?.changes) ? raw.changes.map((c) => ({ ...fields, ...c })) : raw?.changes,
  })
  if (!result.success) throw new Error('The pasted JSON does not match the expected format.')
  return result.data
}
