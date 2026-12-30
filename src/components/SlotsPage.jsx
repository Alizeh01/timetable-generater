import { useState } from 'react'
import { overlapsExisting, slotError } from '../domain/records.js'
import { slotLabel, sortSlots } from '../domain/timetable.js'
import Dialog from './Dialog.jsx'

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export default function SlotsPage({ data, entries, setData }) {
  const [slot, setSlot] = useState({ start: '', end: '' })
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null)
  const slots = sortSlots(data.slots)

  // Ask first when a removal would take scheduled classes with it.
  const change = (next, message, affected) => {
    if (!affected) return setData(next, message)
    setPending({ next, message, affected })
  }
  const toggleDay = (day) => {
    const on = data.days.includes(day)
    const days = WEEK.filter((d) => (d === day ? !on : data.days.includes(d)))
    change({ ...data, days }, `${day} ${on ? 'removed' : 'added'}.`, on ? entries.filter((e) => e.day === day).length : 0)
  }
  const add = (e) => {
    e.preventDefault()
    const problem = slotError(slot, data.slots)
    setError(problem ?? '')
    if (problem) return
    const id = `s${Date.now().toString(36)}`
    setData({ ...data, slots: [...data.slots, { id, ...slot }] },
      overlapsExisting(slot, data.slots) ? `${slotLabel(slot)} added. It overlaps another slot; clashes between them are checked.` : `${slotLabel(slot)} added.`)
    setSlot({ start: '', end: '' })
  }

  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Days and time slots</h1></div></div>
      <section className="panel">
        <h2>Working days</h2>
        <div className="chips days">
          {WEEK.map((d) => <button key={d} aria-pressed={data.days.includes(d)} onClick={() => toggleDay(d)}>{d}</button>)}
        </div>
      </section>
      <section className="panel">
        <h2>Time slots</h2>
        <ul className="slots">
          {slots.map((s) => (
            <li key={s.id}>
              <span>{slotLabel(s)}</span>
              <button className="link danger" aria-label={`Remove ${slotLabel(s)}`}
                onClick={() => change({ ...data, slots: data.slots.filter((x) => x.id !== s.id) }, `${slotLabel(s)} removed.`, entries.filter((e) => e.slotId === s.id).length)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form className="slot-form" onSubmit={add}>
          <label className="field"><span>Start</span><input type="time" value={slot.start} onChange={(e) => setSlot({ ...slot, start: e.target.value })} /></label>
          <label className="field"><span>End</span><input type="time" value={slot.end} onChange={(e) => setSlot({ ...slot, end: e.target.value })} /></label>
          <button className="btn">Add slot</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {pending && (
        <Dialog title="Remove scheduled classes?" onClose={() => setPending(null)}>
          <p>{pending.affected} scheduled {pending.affected === 1 ? 'class uses' : 'classes use'} this time and will be taken off the timetable.</p>
          <div className="dialog-foot">
            <button className="btn" onClick={() => setPending(null)}>Cancel</button>
            <button className="btn danger" onClick={() => { setData(pending.next, pending.message); setPending(null) }}>Remove</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
