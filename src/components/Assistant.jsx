import { useMemo, useState } from 'react'
import { resolve, sessionList, slotLabel } from '../domain/timetable.js'
import { reviewChanges } from '../domain/validator.js'
import { askGroq } from '../ai/groq.js'
import { interpret } from '../ai/interpreter.js'
import { buildManualPrompt, parseManualReply } from '../ai/prompt.js'

const SOURCES = {
  groq: ['Groq AI', 'Sends the timetable data, including instructor names, to Groq.'],
  manual: ['Any AI chat', 'Copy a ready-made prompt into an AI chat, then paste its answer back here.'],
  offline: ['Offline', 'Simple commands matched by rules in the app. This one is not an AI model.'],
}
const EXAMPLES = ['Move the SCD lecture of BSCS-5A to Tuesday morning', 'Move COAL BSCS-5B to R-101', 'Reduce gaps between classes']

export default function Assistant({ data, entries, applyEdit }) {
  const [source, setSource] = useState('groq')
  const [message, setMessage] = useState('')
  const [pasted, setPasted] = useState('')
  const [copied, setCopied] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [proposal, setProposal] = useState(null)

  // Recomputed on every render of new entries, so a stale proposal is checked again.
  const review = useMemo(
    () => (proposal?.changes.length ? reviewChanges(entries, proposal.changes, data) : null),
    [proposal, entries, data],
  )

  const clear = () => { setError(''); setProposal(null) }
  const run = async (work) => {
    clear()
    setBusy(true)
    try {
      setProposal(await work())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const submit = (e) => {
    e.preventDefault()
    const text = message.trim()
    if (!text) return
    if (source === 'offline') run(() => interpret(text, entries, data))
    if (source === 'groq') run(() => askGroq(text, entries, data))
    if (source === 'manual') copyPrompt(text)
  }
  const copyPrompt = async (text) => {
    clear()
    const prompt = buildManualPrompt(text, entries, data)
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied({ ok: true })
    } catch {
      setCopied({ ok: false, prompt })
    }
  }
  const apply = () => {
    if (applyEdit(proposal.changes, 'Suggested change applied.').ok) {
      setProposal(null)
      setMessage('')
      setPasted('')
    }
  }

  const place = (e) => {
    if (!e?.day) return 'Not placed'
    const r = resolve(e, data)
    return `${e.day}, ${r.slot ? slotLabel(r.slot) : e.slotId ?? '?'}, ${e.roomId ?? '?'}, ${r.instructor?.name ?? e.instructorId}`
  }
  const nameOf = (id) => {
    const s = sessionList(data).find((x) => x.id === id)
    const c = s && data.courses.find((x) => x.id === s.courseId)
    return c ? `${c.code} (${c.sectionId})` : `Unknown session ${id}`
  }

  return (
    <aside className="assistant no-print" aria-label="Timetable assistant">
      <h2>Assistant</h2>
      <p className="muted">Describe a change. You review it before anything is saved.</p>

      <div className="segmented" role="group" aria-label="Assistant source">
        {Object.entries(SOURCES).map(([id, [label]]) => (
          <button key={id} aria-pressed={source === id} disabled={busy} onClick={() => { setSource(id); setCopied(null); clear() }}>{label}</button>
        ))}
      </div>
      <p className="hint">{SOURCES[source][1]}</p>

      <form onSubmit={submit}>
        <label className="field">
          <span>Request</span>
          <textarea rows="3" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={EXAMPLES[0]}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit() } }} />
        </label>
        <button className="btn primary wide" disabled={busy || !entries.length || !message.trim()}>
          {busy ? 'Thinking…' : source === 'manual' ? 'Copy prompt' : 'Propose change'}
        </button>
        {!entries.length && <p className="hint">Generate a timetable first.</p>}
      </form>

      {source === 'manual' && copied && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => parseManualReply(pasted)) }}>
          {copied.ok
            ? <p className="hint">Prompt copied. Paste it into your AI chat, then paste the answer below.</p>
            : <label className="field"><span>Copy this prompt by hand</span><textarea rows="4" readOnly value={copied.prompt} onFocus={(e) => e.target.select()} /></label>}
          <label className="field">
            <span>AI answer</span>
            <textarea rows="4" value={pasted} onChange={(e) => setPasted(e.target.value)} />
          </label>
          <button className="btn wide" disabled={!pasted.trim()}>Check answer</button>
        </form>
      )}

      {!proposal && !error && !copied && (
        <div className="examples">
          <span className="muted">Try</span>
          {EXAMPLES.map((x) => <button key={x} className="link" onClick={() => setMessage(x)}>{x}</button>)}
        </div>
      )}

      <div aria-live="polite">
        {error && <div className="verdict bad"><b>No proposal</b><p>{error}</p></div>}
        {proposal && (
          <div className="proposal">
            {proposal.reply && <p>{proposal.reply}</p>}
            {review && (
              <>
                {proposal.changes.map((c) => (
                  <dl key={c.id}>
                    <dt>{nameOf(c.id)}</dt>
                    <dd className="was">{place(entries.find((e) => e.id === c.id))}</dd>
                    <dd className="new">{place(review.entries.find((e) => e.id === c.id))}</dd>
                  </dl>
                ))}
                {review.ok
                  ? <div className="verdict ok"><b>Passed all constraint checks</b></div>
                  : <div className="verdict bad"><b>Blocked by validation</b><ul>{review.conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul></div>}
                <div className="row">
                  <button className="btn" onClick={clear}>Discard</button>
                  <button className="btn primary" disabled={!review.ok} onClick={apply}>Apply</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
