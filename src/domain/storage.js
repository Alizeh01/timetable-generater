import { resolve, sortSlots } from './timetable.js'
import { projectError } from './records.js'

const KEY = 'smart-timetable'

export function loadProject() {
  try {
    const project = JSON.parse(localStorage.getItem(KEY))
    return project && !projectError(project) ? project : null
  } catch {
    return null
  }
}

export function saveProject(project) {
  try {
    localStorage.setItem(KEY, JSON.stringify(project))
    return true
  } catch {
    return false
  }
}

// Quote every cell; neutralise text a spreadsheet would run as a formula.
const cell = (value) => {
  const text = String(value)
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
}

export function toCSV(entries, data) {
  const slotOrder = sortSlots(data.slots).map((s) => s.id)
  const rows = [...entries]
    .sort(
      (a, b) =>
        data.days.indexOf(a.day) - data.days.indexOf(b.day) ||
        slotOrder.indexOf(a.slotId) - slotOrder.indexOf(b.slotId),
    )
    .map((e) => {
      const r = resolve(e, data)
      return [r.day, r.slot.start, r.slot.end, r.course.code, r.course.title, r.course.sectionId, r.instructor.name, r.room.id]
    })
  return [['Day', 'Start', 'End', 'Course', 'Title', 'Section', 'Instructor', 'Classroom'], ...rows]
    .map((row) => row.map(cell).join(','))
    .join('\r\n')
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
