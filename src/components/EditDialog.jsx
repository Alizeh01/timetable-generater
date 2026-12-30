import { useMemo, useState } from 'react'
import { sessionList, slotLabel, sortSlots } from '../domain/timetable.js'
import { findAlternatives } from '../domain/scheduler.js'
import { reviewChanges } from '../domain/validator.js'
import Dialog from './Dialog.jsx'

const FIELDS = ['day', 'slotId', 'roomId', 'instructorId']

export default function EditDialog({ id, data, entries, applyEdit, onClose }) {
  const placed = entries.find((e) => e.id === id)
  const [form, setForm] = useState(() => {
    const e = placed ?? sessionList(data).find((s) => s.id === id)
    return Object.fromEntries(FIELDS.map((k) => [k, e[k] ?? '']))
  })
  const course = data.courses.find((c) => c.id === id.split('#')[0])
  const section = data.sections.find((s) => s.id === course.sectionId)
  const slots = sortSlots(data.slots)

  const complete = FIELDS.every((k) => form[k])
  const changed = !placed || FIELDS.some((k) => form[k] !== placed[k])
  const review = useMemo(() => (complete ? reviewChanges(entries, [{ id, ...form }], data) : null), [form, entries, data])
  const free = useMemo(() => findAlternatives(id, entries, data), [id, entries, data])

  const pick = (key, label, options) => (
    <label className="field">
      <span>{label}</span>
      <select value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
        <option value="" disabled>Choose</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )
  const save = (e) => {
    e.preventDefault()
    if (applyEdit([{ id, ...form }], `${course.code} (${course.sectionId}) updated.`).ok) onClose()
  }

  return (
    <Dialog title={`${course.code}, ${course.sectionId}`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted">{course.title}. {section?.size} students{course.lab ? ', needs a laboratory' : ''}.</p>
        <div className="two">
          {pick('day', 'Day', data.days.map((d) => [d, d]))}
          {pick('slotId', 'Time', slots.map((s) => [s.id, slotLabel(s)]))}
          {pick('roomId', 'Classroom', data.rooms.map((r) => [r.id, `${r.id} (${r.type === 'lab' ? 'lab' : 'lecture'}, ${r.capacity} seats)`]))}
          {pick('instructorId', 'Instructor', data.instructors.map((i) => [i.id, i.name]))}
        </div>

        <div aria-live="polite">
          {review && !review.ok && (
            <div className="verdict bad">
              <b>This change cannot be saved</b>
              <ul>{review.conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
            </div>
          )}
          {review?.ok && changed && <div className="verdict ok"><b>No conflicts</b></div>}
        </div>

        {free.length > 0 && (
          <div className="free-list">
            <span className="muted">Free places for this class</span>
            <div className="chips">
              {free.map((f) => (
                <button type="button" key={`${f.day}${f.slotId}`} onClick={() => setForm(Object.fromEntries(FIELDS.map((k) => [k, f[k]])))}>
                  {f.day}, {data.slots.find((s) => s.id === f.slotId).start}, {f.roomId}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!review?.ok || !changed}>Save change</button>
        </div>
      </form>
    </Dialog>
  )
}
