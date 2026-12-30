import { useEffect, useMemo, useRef, useState } from 'react'
import sample from './data/sample.json'
import { generateTimetable } from './domain/scheduler.js'
import { reconcile } from './domain/timetable.js'
import { reviewChanges, validateTimetable } from './domain/validator.js'
import { projectError } from './domain/records.js'
import { download, loadProject, saveProject, toCSV } from './domain/storage.js'
import TimetablePage from './components/TimetablePage.jsx'
import RecordsPage from './components/RecordsPage.jsx'
import SlotsPage from './components/SlotsPage.jsx'

const TABS = [
  ['timetable', 'Timetable'],
  ['courses', 'Courses'],
  ['instructors', 'Instructors'],
  ['rooms', 'Classrooms'],
  ['sections', 'Sections'],
  ['slots', 'Days & slots'],
]
const tabFromHash = () => {
  const tab = location.hash.slice(1)
  return TABS.some(([id]) => id === tab) ? tab : 'timetable'
}
const firstProject = () => loadProject() ?? { data: sample, entries: [], approved: null }

export default function App() {
  const [project, setProject] = useState(firstProject)
  const [undo, setUndo] = useState(null)
  const [tab, setTab] = useState(tabFromHash)
  const [toast, setToast] = useState(null)
  const [failed, setFailed] = useState([])
  const fileInput = useRef(null)
  const { data, entries, approved } = project

  const report = useMemo(() => validateTimetable(entries, data), [entries, data])
  // The approved copy is a separate snapshot: edits and AI proposals never touch it.
  const isApproved = !!approved && approved.stamp === JSON.stringify([entries, data])
  const canRestore = !!approved && !isApproved && validateTimetable(approved.entries, data).valid

  const notify = (text, tone = 'ok', canUndo = false) => setToast({ text, tone, canUndo, key: Date.now() })

  useEffect(() => {
    if (!saveProject(project)) notify('The browser could not save your work. Export a project file.', 'bad')
  }, [project])
  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  const commit = (next, message) => {
    setUndo(project)
    setProject({ ...project, ...next })
    setFailed([])
    if (message) notify(message, 'ok', true)
  }

  const setData = (nextData, message) => {
    const nextEntries = reconcile(entries, data, nextData)
    const lost = entries.length - nextEntries.length
    commit({ data: nextData, entries: nextEntries }, lost ? `${message} ${lost} scheduled ${lost === 1 ? 'class was' : 'classes were'} removed.` : message)
  }

  /** Every edit goes through here. Returns the review so callers can show the reasons. */
  const applyEdit = (changes, message) => {
    const review = reviewChanges(entries, changes, data)
    if (review.ok) commit({ entries: review.entries }, message)
    return review
  }

  const generate = () => {
    if (!data.courses.length || !data.rooms.length || !data.days.length || !data.slots.length)
      return notify('Add at least one course, classroom, day and time slot first.', 'bad')
    const result = generateTimetable(data, { seed: Date.now() })
    commit({ entries: result.entries })
    setFailed(result.failed)
    if (result.failed.length) notify(`${result.entries.length} classes placed, ${result.failed.length} could not be placed.`, 'bad', true)
    else notify(`Timetable generated: ${result.entries.length} classes, no conflicts.`, 'ok', true)
  }

  const approve = () => {
    if (!report.valid) return
    setProject({ ...project, approved: { entries, stamp: JSON.stringify([entries, data]), at: new Date().toISOString() } })
    notify('Timetable approved.')
  }

  const importFile = async (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    let next
    try {
      next = JSON.parse(await file.text())
    } catch {
      return notify('That file is not valid JSON.', 'bad')
    }
    const error = projectError(next)
    if (error) return notify(error, 'bad')
    commit({ data: next.data, entries: reconcile(next.entries, next.data, next.data), approved: null }, 'Project opened.')
  }

  const exportAs = (kind) => {
    if (kind === 'csv') download('timetable.csv', '\ufeff' + toCSV(entries, data), 'text/csv;charset=utf-8')
    if (kind === 'json') download('timetable-project.json', JSON.stringify({ data, entries }, null, 2), 'application/json')
    if (kind === 'pdf') window.print()
  }

  const status = isApproved
    ? ['ok', 'Approved']
    : !entries.length
      ? ['idle', 'Not generated']
      : report.conflicts.length
        ? ['bad', `${report.conflicts.length} ${report.conflicts.length === 1 ? 'conflict' : 'conflicts'}`]
        : report.missing.length
          ? ['warn', `${report.missing.length} not placed`]
          : ['draft', 'Valid draft']

  return (
    <>
      <header className="top no-print">
        <div className="brand">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          Smart Timetable
        </div>
        <nav aria-label="Sections">
          {TABS.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <span className={`status ${status[0]}`}>{status[1]}</span>
      </header>

      <main>
        {tab === 'timetable' && (
          <TimetablePage
            {...{ data, entries, report, failed, isApproved, approved, canRestore, generate, approve, applyEdit, exportAs, notify }}
            restore={() => commit({ entries: approved.entries }, 'Approved timetable restored.')}
            openFile={() => fileInput.current.click()}
          />
        )}
        {tab === 'slots' && <SlotsPage data={data} entries={entries} setData={setData} />}
        {!['timetable', 'slots'].includes(tab) && (
          <RecordsPage key={tab} kind={tab} data={data} entries={entries} setData={setData} notify={notify} />
        )}
      </main>

      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
      <div className="toasts no-print" role="status">
        {toast && (
          <div className={`toast ${toast.tone}`} key={toast.key}>
            <span>{toast.text}</span>
            {toast.canUndo && undo && (
              <button onClick={() => { setProject(undo); setUndo(null); setFailed([]); setToast(null) }}>Undo</button>
            )}
            <button aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
          </div>
        )}
      </div>
    </>
  )
}
