import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, Clock3, X } from 'lucide-react'

type TimerTask = { id: string; title: string; completed: boolean; isRoutine?: boolean }
type TimerSession = {
  taskId: string
  status: 'running' | 'paused'
  endAt: number
  remainingMs: number
}

const storageKey = 'pulse.deepWorkTimer'
const presets = [25, 45, 60, 90]

function readSession(): TimerSession | null {
  const raw = localStorage.getItem(storageKey)
  if (!raw) return null
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'object' || value === null || !('taskId' in value) || typeof value.taskId !== 'string' ||
      !('status' in value) || (value.status !== 'running' && value.status !== 'paused') ||
      !('endAt' in value) || typeof value.endAt !== 'number' || !Number.isFinite(value.endAt) ||
      !('remainingMs' in value) || typeof value.remainingMs !== 'number' || !Number.isFinite(value.remainingMs) ||
      value.remainingMs < 0 || value.remainingMs > 480 * 60_000) {
    throw new Error('Invalid saved timer.')
  }
  return { taskId: value.taskId, status: value.status, endAt: value.endAt, remainingMs: value.remainingMs }
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function DeepWorkTimer({ tasks }: { tasks: TimerTask[] }) {
  const [initial] = useState(() => {
    try { return { session: readSession(), error: '' } }
    catch (error) {
      console.error('Could not read the deep-work timer:', error)
      return { session: null, error: 'The saved timer could not be read. Starting a new timer will replace it.' }
    }
  })
  const [session, setSession] = useState<TimerSession | null>(initial.session)
  const [storageError, setStorageError] = useState(initial.error)
  const [open, setOpen] = useState(false)
  const [duration, setDuration] = useState('25')
  const [taskId, setTaskId] = useState('')
  const [now, setNow] = useState(Date.now)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const remaining = session ? session.status === 'running' ? Math.max(0, session.endAt - now) : session.remainingMs : 0
  const finished = session !== null && remaining <= 0
  const selectedTask = session && tasks.find((task) => task.id === session.taskId)

  useEffect(() => {
    if (!session || session.status !== 'running') return
    const update = () => setNow(Date.now())
    update()
    const interval = window.setInterval(update, 1000)
    const onVisibilityChange = () => { if (!document.hidden) update() }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisibilityChange) }
  }, [session])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey) return
      try { setSession(readSession()); setNow(Date.now()); setStorageError('') }
      catch (error) {
        console.error('Could not read the updated deep-work timer:', error)
        setStorageError('The timer changed in another tab but could not be read.')
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const save = (next: TimerSession | null) => {
    setSession(next)
    setNow(Date.now())
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next))
      else localStorage.removeItem(storageKey)
      setStorageError('')
    } catch (error) {
      console.error('Could not save the deep-work timer:', error)
      setStorageError('The timer could not be saved in this browser. It may be lost on reload.')
    }
  }
  const start = (event: FormEvent) => {
    event.preventDefault()
    const minutes = Number(duration)
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) return
    const remainingMs = minutes * 60_000
    save({ taskId, status: 'running', endAt: Date.now() + remainingMs, remainingMs })
  }
  const pause = () => {
    if (!session) return
    const remainingMs = Math.max(0, session.endAt - Date.now())
    save({ ...session, status: 'paused', remainingMs })
  }
  const resume = () => {
    if (session && session.remainingMs > 0) save({ ...session, status: 'running', endAt: Date.now() + session.remainingMs })
  }
  const close = () => { setOpen(false); triggerRef.current?.focus() }

  return <div className="deep-work-widget">
    {open && <section className="deep-work-panel" id="deep-work-panel" aria-label="Deep work timer" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
      <div className="deep-work-heading"><div><span className="section-kicker">MAKE SPACE TO FOCUS</span><h2>Deep work</h2></div><button className="icon-button" aria-label="Close timer" onClick={close}><X size={18} /></button></div>
      {storageError && <p className="deep-work-error" role="alert">{storageError}</p>}
      {!session ? <form onSubmit={start}>
        <p>Choose how long you want to focus.</p>
        <div className="deep-work-presets" aria-label="Duration presets">{presets.map((minutes) => <button type="button" className={duration === String(minutes) ? 'active' : ''} aria-pressed={duration === String(minutes)} key={minutes} onClick={() => setDuration(String(minutes))}>{minutes} min</button>)}</div>
        <label className="form-field"><span>Duration in minutes (1–480)</span><input type="number" min="1" max="480" step="1" required value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
        <label className="form-field"><span>Link a task (optional)</span><select value={taskId} onChange={(event) => setTaskId(event.target.value)}><option value="">No task linked</option>{tasks.filter((task) => !task.completed || task.isRoutine).map((task) => <option value={task.id} key={task.id}>{task.title}{task.isRoutine ? ' (routine)' : ''}</option>)}</select></label>
        <button className="button button-primary deep-work-start" type="submit">Start focusing</button>
      </form> : <div className="deep-work-session">
        <span className="deep-work-status">{finished ? 'SESSION COMPLETE' : session.status === 'paused' ? 'PAUSED' : 'FOCUS IN PROGRESS'}</span>
        <div className="deep-work-time" aria-label={`${formatTime(remaining)} remaining`}>{formatTime(remaining)}</div>
        <p>{session.taskId ? selectedTask ? `Focusing on ${selectedTask.title}` : 'Linked task is no longer available.' : 'A little time for what matters.'}</p>
        <div className="deep-work-actions">{!finished && <button className="button button-primary" onClick={session.status === 'running' ? pause : resume}>{session.status === 'running' ? 'Pause' : 'Resume'}</button>}<button className="button button-secondary" onClick={() => save(null)}>{finished ? 'Done' : 'Stop timer'}</button></div>
      </div>}
      <p className="deep-work-note">Your timer is saved on this device. No notification is sent when Pulse is closed.</p>
    </section>}
    <button ref={triggerRef} className={`deep-work-trigger ${finished ? 'complete' : ''}`} aria-label={open ? 'Close deep work timer' : finished ? 'Open deep work timer, session complete' : 'Open deep work timer'} aria-expanded={open} aria-controls="deep-work-panel" onClick={() => setOpen((current) => !current)}><Clock3 size={22} />{session && !finished && <span>{formatTime(remaining)}</span>}{finished && <CheckCircle2 size={16} className="deep-work-complete-icon" />}</button>
    <span className="deep-work-live" role="status">{finished ? 'Deep work session complete.' : ''}</span>
  </div>
}
