import { useState } from 'react'
import { recordErrors, removalBlock } from '../domain/records.js'
import { slotKey, slotLabel, sortSlots } from '../domain/timetable.js'
import Dialog from './Dialog.jsx'

const instructorName = (data, id) => data.instructors.find((i) => i.id === id)?.name ?? id

const KINDS = {
  courses: {
    title: 'Courses', one: 'course',
    empty: { code: '', title: '', sessions: 2, instructorId: '', sectionId: '', lab: false },
    label: (r) => `${r.code} (${r.sectionId})`,
    columns: [
      ['Code', (r) => <b>{r.code}</b>],
      ['Title', (r) => r.title],
      ['Section', (r) => r.sectionId],
      ['Instructor', (r, d) => instructorName(d, r.instructorId)],
      ['Weekly classes', (r) => r.sessions, 'num'],
      ['Room needed', (r) => (r.lab ? 'Laboratory' : 'Any')],
    ],
    fields: () => [
      ['code', 'Course code'], ['title', 'Title'],
      ['sectionId', 'Section', (d) => d.sections.map((s) => [s.id, `${s.id} (${s.size} students)`])],
      ['instructorId', 'Instructor', (d) => d.instructors.map((i) => [i.id, i.name])],
      ['sessions', 'Weekly classes', 'number'], ['lab', 'Needs a laboratory', 'check'],
    ],
  },
  instructors: {
    title: 'Instructors', one: 'instructor',
    empty: { id: '', name: '', unavailable: [] },
    label: (r) => r.name,
    columns: [
      ['ID', (r) => <b>{r.id}</b>],
      ['Name', (r) => r.name],
      ['Assigned courses', (r, d) => d.courses.filter((c) => c.instructorId === r.id).map((c) => `${c.code} (${c.sectionId})`).join(', ') || 'None'],
      ['Available slots', (r, d) => {
        const all = d.days.length * d.slots.length
        const off = d.days.flatMap((x) => d.slots.map((s) => slotKey(x, s.id))).filter((k) => r.unavailable.includes(k)).length
        return `${all - off} of ${all}`
      }, 'num'],
    ],
    fields: () => [['id', 'Instructor ID'], ['name', 'Name'], ['unavailable', 'Availability', 'availability']],
  },
  rooms: {
    title: 'Classrooms', one: 'classroom',
    empty: { id: '', capacity: 40, type: 'lecture' },
    label: (r) => r.id,
    columns: [
      ['Room', (r) => <b>{r.id}</b>],
      ['Type', (r) => (r.type === 'lab' ? 'Laboratory' : 'Lecture room')],
      ['Capacity', (r) => r.capacity, 'num'],
    ],
    fields: () => [['id', 'Room number'], ['capacity', 'Capacity', 'number'], ['type', 'Type', () => [['lecture', 'Lecture room'], ['lab', 'Laboratory']]]],
  },
  sections: {
    title: 'Sections', one: 'section',
    empty: { id: '', size: 40 },
    label: (r) => r.id,
    columns: [
      ['Section', (r) => <b>{r.id}</b>],
      ['Courses', (r, d) => d.courses.filter((c) => c.sectionId === r.id).map((c) => c.code).join(', ') || 'None'],
      ['Students', (r) => r.size, 'num'],
    ],
    fields: () => [['id', 'Section name'], ['size', 'Expected students', 'number']],
  },
}

function Availability({ value, onChange, data }) {
  const slots = sortSlots(data.slots)
  const toggle = (keys) => {
    const allOff = keys.every((k) => value.includes(k))
    onChange(allOff ? value.filter((k) => !keys.includes(k)) : [...new Set([...value, ...keys])])
  }
  return (
    <div className="field">
      <span>Availability</span>
      <small className="muted">Select a slot to switch it. Select a day to switch the whole day.</small>
      <div className="grid-scroll">
        <table className="avail">
          <thead><tr><td />{slots.map((s) => <th scope="col" key={s.id}>{s.start}</th>)}</tr></thead>
          <tbody>
            {data.days.map((day) => (
              <tr key={day}>
                <th scope="row"><button type="button" className="link" onClick={() => toggle(slots.map((s) => slotKey(day, s.id)))}>{day}</button></th>
                {slots.map((s) => {
                  const free = !value.includes(slotKey(day, s.id))
                  return (
                    <td key={s.id}>
                      <button type="button" aria-pressed={free} aria-label={`${day} ${slotLabel(s)} ${free ? 'available' : 'unavailable'}`}
                        onClick={() => toggle([slotKey(day, s.id)])}>{free ? 'Yes' : 'No'}</button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function RecordForm({ kind, record, data, onSave, onClose }) {
  const spec = KINDS[kind]
  const isNew = !record
  const [form, setForm] = useState(record ?? spec.empty)
  const [errors, setErrors] = useState({})
  const set = (key, v) => { setForm({ ...form, [key]: v }); setErrors({ ...errors, [key]: undefined }) }

  const submit = (e) => {
    e.preventDefault()
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
    const found = recordErrors(kind, clean, data, record?.id ?? null)
    if (Object.keys(found).length) return setErrors(found)
    onSave(clean)
  }

  return (
    <Dialog title={isNew ? `Add ${spec.one}` : `Edit ${spec.label(record)}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {spec.fields().map(([key, label, type]) => {
          if (type === 'availability') return <Availability key={key} value={form[key]} onChange={(v) => set(key, v)} data={data} />
          if (type === 'check')
            return <label key={key} className="check"><input type="checkbox" checked={form[key]} onChange={(e) => set(key, e.target.checked)} /> {label}</label>
          const shared = { 'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? `err-${key}` : undefined }
          return (
            <label key={key} className="field">
              <span>{label}</span>
              {typeof type === 'function' ? (
                <select {...shared} value={form[key]} onChange={(e) => set(key, e.target.value)}>
                  <option value="" disabled>Choose</option>
                  {type(data).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              ) : (
                <input {...shared} type={type ?? 'text'} min={type && 1} disabled={key === 'id' && !isNew} value={form[key]}
                  onChange={(e) => set(key, type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />
              )}
              {errors[key] && <small className="error" id={`err-${key}`}>{errors[key]}</small>}
            </label>
          )
        })}
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{isNew ? `Add ${spec.one}` : 'Save changes'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export default function RecordsPage({ kind, data, entries, setData, notify }) {
  const spec = KINDS[kind]
  const [form, setForm] = useState(null)
  const [removing, setRemoving] = useState(null)
  const list = data[kind]

  const save = (record) => {
    const existing = form.record
    const next = existing
      ? list.map((r) => (r.id === existing.id ? record : r))
      : [...list, kind === 'courses' ? { ...record, id: `c${Date.now().toString(36)}` } : record]
    setData({ ...data, [kind]: next }, `${spec.label(record)} ${existing ? 'updated' : 'added'}.`)
    setForm(null)
  }
  const askRemove = (r) => {
    const block = removalBlock(kind, r.id, data)
    block ? notify(block, 'bad') : setRemoving(r)
  }
  const scheduled = (r) => entries.filter((e) => (kind === 'courses' ? e.courseId === r.id : kind === 'rooms' ? e.roomId === r.id : e.instructorId === r.id && kind === 'instructors')).length

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{spec.title}</h1></div>
        <button className="btn primary" onClick={() => setForm({})}>Add {spec.one}</button>
      </div>
      {list.length ? (
        <div className="grid-scroll">
          <table className="list">
            <thead><tr>{spec.columns.map(([h, , cls]) => <th scope="col" key={h} className={cls}>{h}</th>)}<th><span className="sr">Actions</span></th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  {spec.columns.map(([h, cell, cls]) => <td key={h} className={cls}>{cell(r, data)}</td>)}
                  <td className="row-actions">
                    <button className="link" aria-label={`Edit ${spec.label(r)}`} onClick={() => setForm({ record: r })}>Edit</button>
                    <button className="link danger" aria-label={`Remove ${spec.label(r)}`} onClick={() => askRemove(r)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty"><h2>No {spec.title.toLowerCase()} yet</h2><button className="btn primary" onClick={() => setForm({})}>Add {spec.one}</button></div>
      )}
      {form && <RecordForm kind={kind} record={form.record} data={data} onSave={save} onClose={() => setForm(null)} />}
      {removing && (
        <Dialog title={`Remove ${spec.label(removing)}?`} onClose={() => setRemoving(null)}>
          <p>{scheduled(removing) ? `${scheduled(removing)} scheduled classes that use it will also be removed from the timetable.` : 'No scheduled classes use it.'}</p>
          <div className="dialog-foot">
            <button className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn danger" onClick={() => {
              setData({ ...data, [kind]: list.filter((r) => r.id !== removing.id) }, `${spec.label(removing)} removed.`)
              setRemoving(null)
            }}>Remove {spec.one}</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
