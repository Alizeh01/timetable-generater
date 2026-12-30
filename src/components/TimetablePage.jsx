import { useMemo, useRef, useState } from 'react'
import { resolve, sessionList, slotLabel, sortSlots } from '../domain/timetable.js'
import { reviewChanges } from '../domain/validator.js'
import EditDialog from './EditDialog.jsx'
import Assistant from './Assistant.jsx'

const TINTS = 8

export default function TimetablePage(props) {
  const { data, entries, report, failed, isApproved, approved, canRestore } = props
  const { generate, approve, restore, applyEdit, exportAs, openFile, notify } = props
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [drag, setDrag] = useState(null)
  const menu = useRef(null)

  const slots = useMemo(() => sortSlots(data.slots), [data.slots])
  const tint = useMemo(() => {
    const codes = [...new Set(data.courses.map((c) => c.code))]
    return (code) => codes.indexOf(code) % TINTS
  }, [data.courses])
  const rows = useMemo(() => entries.map((e) => resolve(e, data)), [entries, data])
  const troubled = new Set(report.conflicts.flatMap((c) => c.entryIds))

  const [by, value] = filter.split(/:(.*)/s)
  const shown = rows.filter((r) =>
    by === 'section' ? r.section?.id === value
    : by === 'instructor' ? r.instructor?.id === value
    : by === 'room' ? r.room?.id === value
    : true)
  const filterName = by === 'all' ? 'All sections' : by === 'instructor' ? data.instructors.find((i) => i.id === value)?.name : value

  // While dragging, test the target cells once with the same rules as every other edit.
  const drops = useMemo(() => {
    if (!drag) return null
    const map = new Map()
    for (const day of data.days)
      for (const s of data.slots)
        map.set(`${day}|${s.id}`, reviewChanges(entries, [{ id: drag, day, slotId: s.id }], data).ok)
    return map
  }, [drag, entries, data])

  const drop = (day, slot) => {
    const id = drag
    setDrag(null)
    const entry = entries.find((e) => e.id === id)
    if (!entry || (entry.day === day && entry.slotId === slot.id)) return
    const { course } = resolve(entry, data)
    const review = applyEdit([{ id, day, slotId: slot.id }], `${course.code} (${course.sectionId}) moved to ${day}, ${slotLabel(slot)}.`)
    if (!review.ok) notify(`Move rejected. ${review.conflicts[0].message}`, 'bad')
  }

  const pickExport = (kind) => {
    menu.current.open = false
    kind === 'open' ? openFile() : exportAs(kind)
  }
  const reasonFor = (id) => failed.find((f) => f.session.id === id)?.reason

  return (
    <div className="workspace">
      <section className="sheet-area">
        <div className="page-head">
          <div>
            <h1>Weekly timetable</h1>
            <p className="print-only">{filterName}</p>
            <p className="no-print">Select a class to edit it, or drag it to another slot.</p>
          </div>
          <div className="actions no-print">
            <label className="inline">
              <span>Show</span>
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All sections</option>
                <optgroup label="Section">{data.sections.map((s) => <option key={s.id} value={`section:${s.id}`}>{s.id}</option>)}</optgroup>
                <optgroup label="Instructor">{data.instructors.map((i) => <option key={i.id} value={`instructor:${i.id}`}>{i.name}</option>)}</optgroup>
                <optgroup label="Classroom">{data.rooms.map((r) => <option key={r.id} value={`room:${r.id}`}>{r.id}</option>)}</optgroup>
              </select>
            </label>
            <details className="menu" ref={menu} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
              <summary className="btn">File</summary>
              <div>
                <button disabled={!entries.length} onClick={() => pickExport('csv')}>Export CSV</button>
                <button disabled={!entries.length} onClick={() => pickExport('pdf')}>Print or save as PDF</button>
                <button onClick={() => pickExport('json')}>Save project file</button>
                <button onClick={() => pickExport('open')}>Open project file</button>
              </div>
            </details>
            <button className="btn" disabled={!report.valid || isApproved} onClick={approve}
              title={report.valid ? undefined : 'Only a complete timetable without conflicts can be approved'}>
              Approve
            </button>
            <button className="btn primary" onClick={generate}>{entries.length ? 'Regenerate' : 'Generate timetable'}</button>
          </div>
        </div>

        {approved && !isApproved && (
          <div className="note no-print">
            <span>This draft differs from the timetable approved on {new Date(approved.at).toLocaleString()}.</span>
            {canRestore
              ? <button className="link" onClick={restore}>Restore approved timetable</button>
              : <span>The approved version no longer fits the current records.</span>}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="empty">
            <h2>No timetable yet</h2>
            <p>{data.courses.length} courses need {sessionList(data).length} weekly classes. Generate a timetable to place them.</p>
            <button className="btn primary" onClick={generate}>Generate timetable</button>
          </div>
        ) : (
          <div className="grid-scroll" tabIndex="0" role="region" aria-label={`Timetable, ${filterName}`}>
            <table className="grid">
              <thead>
                <tr><th scope="col">Time</th>{data.days.map((d) => <th scope="col" key={d}>{d}</th>)}</tr>
              </thead>
              <tbody>
                {slots.map((slot) => (
                  <tr key={slot.id}>
                    <th scope="row"><b>{slot.start}</b><span>{slot.end}</span></th>
                    {data.days.map((day) => {
                      const here = shown.filter((r) => r.day === day && r.slot?.id === slot.id)
                      const allowed = drops?.get(`${day}|${slot.id}`)
                      return (
                        <td key={day}
                          className={drops ? (allowed ? 'can' : 'cannot') : ''}
                          onDragOver={(e) => drag && e.preventDefault()}
                          onDrop={(e) => { e.preventDefault(); drop(day, slot) }}>
                          {here.map((r) => (
                            <button key={r.entry.id} draggable
                              className={`class t${tint(r.course.code)} ${troubled.has(r.entry.id) ? 'bad' : ''} ${drag === r.entry.id ? 'dragging' : ''}`}
                              onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.entry.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => setDrag(r.entry.id)) }}
                              onDragEnd={() => setDrag(null)}
                              onClick={() => setEditing(r.entry.id)}>
                              <span className="line"><b>{r.course.code}</b><span>{r.room.id}</span></span>
                              <span>{r.course.sectionId}</span>
                              <span>{r.instructor.name}</span>
                              {troubled.has(r.entry.id) && <strong>Conflict</strong>}
                            </button>
                          ))}
                          {!here.length && <span className="free">Free</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {report.conflicts.length > 0 && (
          <section className="issues bad no-print">
            <h2>Conflicts</h2>
            <ul>
              {report.conflicts.map((c, i) => (
                <li key={i}><span>{c.message}</span><button className="link" onClick={() => setEditing(c.entryIds.at(-1))}>Edit class</button></li>
              ))}
            </ul>
          </section>
        )}
        {entries.length > 0 && report.missing.length > 0 && (
          <section className="issues warn no-print">
            <h2>Not placed yet</h2>
            <ul>
              {report.missing.map((s) => {
                const c = data.courses.find((x) => x.id === s.courseId)
                return (
                  <li key={s.id}>
                    <span><b>{c.code}</b> ({c.sectionId}), class {s.id.split('#')[1]} of {c.sessions}. {reasonFor(s.id)}</span>
                    <button className="link" onClick={() => setEditing(s.id)}>Place class</button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </section>

      <Assistant {...{ data, entries, applyEdit }} />
      {editing && <EditDialog key={editing} id={editing} {...{ data, entries, applyEdit }} onClose={() => setEditing(null)} />}
    </div>
  )
}
