import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowRight, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronLeft,
  ChevronRight, Circle, Clock3, Compass, FolderKanban, Heart, Leaf,
  Download, ListTodo, Menu, MoreHorizontal, Plus, Search, Settings, Sparkles, Target, X,
} from 'lucide-react'
import dailyQuotesByTheme from './data/daily-quotes.json'

type Page = 'today' | 'plan' | 'calendar' | 'insights' | 'settings'
type PlanTab = 'Overview' | 'Goals' | 'Projects' | 'Tasks' | 'Routines' | 'Ask Pulse'
type Task = {
  id: string
  title: string
  date: string
  priority: 'low' | 'medium' | 'high'
  completed: boolean
  scheduledAt: string
  createdAt: string
  completedAt: string
  projectId?: string
  goalId?: string
  isRoutine?: boolean
  recurrence?: Recurrence
  completedDates?: string[]
}
type Recurrence = 'daily' | 'weekly' | 'monthly'
type TaskOccurrence = Task & { occurrenceDate: string }
type CollectionKind = 'Goals' | 'Projects'
type PlanItem = { id: string; name: string; createdAt: string }
type Project = PlanItem & { deadline?: string }
type Goal = PlanItem & { projectId: string }
type LegacyCollections = { Goals: PlanItem[]; Projects: PlanItem[]; Routines: PlanItem[] }
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const navItems: { id: Page; label: string; icon: typeof Compass }[] = [
  { id: 'today', label: 'Today', icon: CheckCircle2 },
  { id: 'plan', label: 'Plan', icon: Compass },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'insights', label: 'Insights', icon: Activity },
]
const planTabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Tasks', 'Routines', 'Ask Pulse']
const planTabForPath = (segment?: string): PlanTab => segment === 'ai' ? 'Ask Pulse' : planTabs.find((tab) => tab.toLowerCase() === segment?.replaceAll('-', ' ')) ?? 'Overview'
const readLegacyCollections = () => readStorage<LegacyCollections>('pulse.collections', { Goals: [], Projects: [], Routines: [] })
const todayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const readStorage = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}
const formatDate = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options).format(date)
const parseDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const readTasks = () => readStorage<Task[]>('pulse.tasks', []).map((task) => task.isRoutine ? {
  ...task,
  recurrence: task.recurrence ?? 'daily' as Recurrence,
  completedDates: task.completedDates ?? (task.completedAt ? [task.completedAt] : []),
  completed: false,
  completedAt: '',
} : task)
const taskOccursOn = (task: Task, date: string, projects: Project[]) => {
  if (!task.isRoutine) return task.date === date
  if (date < task.date) return false
  const deadline = projects.find((project) => project.id === task.projectId)?.deadline
  if (deadline && date > deadline) return false
  const start = parseDate(task.date)
  const occurrence = parseDate(date)
  if ((task.recurrence ?? 'daily') === 'daily') return true
  if (task.recurrence === 'weekly') return start.getDay() === occurrence.getDay()
  const lastDay = new Date(occurrence.getFullYear(), occurrence.getMonth() + 1, 0).getDate()
  return occurrence.getDate() === Math.min(start.getDate(), lastDay)
}
const tasksForDate = (tasks: Task[], projects: Project[], date: string): TaskOccurrence[] => tasks
  .filter((task) => taskOccursOn(task, date, projects))
  .map((task) => {
    const completed = task.isRoutine ? task.completedDates?.includes(date) ?? false : task.completed
    return { ...task, date, completed, completedAt: completed ? date : '', occurrenceDate: date }
  })
const dailyQuotes = Object.values(dailyQuotesByTheme).flat()
const getDailyQuote = (date = new Date()) => {
  const dayNumber = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
  return dailyQuotes[dayNumber % dailyQuotes.length]
}

function App() {
  const [page, setPage] = useState<Page>(() => {
    const path = window.location.pathname.split('/').filter(Boolean)[0]
    return path === 'plan' || path === 'calendar' || path === 'insights' || path === 'settings' ? path : 'today'
  })
  const [planTab, setPlanTab] = useState<PlanTab>(() => {
    const path = window.location.pathname.split('/').filter(Boolean)
    return path[0] === 'plan' && path[1] ? planTabForPath(path[1]) : 'Overview'
  })
  const [tasks, setTasks] = useState<Task[]>(readTasks)
  const [projects, setProjects] = useState<Project[]>(() => readStorage<Project[]>('pulse.projects', readLegacyCollections().Projects))
  const [goals, setGoals] = useState<Goal[]>(() => readStorage<Goal[]>('pulse.goals', readLegacyCollections().Goals.map((goal) => ({ ...goal, projectId: '' }))))
  const [reflections, setReflections] = useState<Record<string, string>>(() => readStorage('pulse.reflections', {}))
  const [dailyQuote, setDailyQuote] = useState(getDailyQuote)
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [newTaskIsRoutine, setNewTaskIsRoutine] = useState(false)
  const [creationKind, setCreationKind] = useState<CollectionKind | null>(null)
  const [goalCreationProjectId, setGoalCreationProjectId] = useState('')
  const [createdProjectId, setCreatedProjectId] = useState('')
  const [createdGoalId, setCreatedGoalId] = useState('')
  const [showAsk, setShowAsk] = useState(() => ['/plan/ask-pulse', '/plan/ai'].includes(window.location.pathname))
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [appInstalled, setAppInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [taskSearch, setTaskSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayKey())

  useEffect(() => { localStorage.setItem('pulse.tasks', JSON.stringify(tasks)) }, [tasks])
  useEffect(() => { localStorage.setItem('pulse.projects', JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem('pulse.goals', JSON.stringify(goals)) }, [goals])
  useEffect(() => { localStorage.setItem('pulse.reflections', JSON.stringify(reflections)) }, [reflections])
  useEffect(() => {
    let timer = 0
    const scheduleNextDay = () => {
      const now = new Date()
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = window.setTimeout(() => {
        setDailyQuote(getDailyQuote())
        scheduleNextDay()
      }, tomorrow.getTime() - now.getTime() + 50)
    }
    scheduleNextDay()
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setAppInstalled(true)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setShowAsk(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])
  useEffect(() => {
    if (window.location.pathname === '/') window.history.replaceState({}, '', '/today')
    const handlePop = () => {
      const [path, nested] = window.location.pathname.split('/').filter(Boolean)
      setPage(path === 'plan' || path === 'calendar' || path === 'insights' || path === 'settings' ? path : 'today')
      if (path === 'plan') setPlanTab(planTabForPath(nested))
    }
    window.addEventListener('popstate', handlePop)
    return () => window.removeEventListener('popstate', handlePop)
  }, [])

  const navigate = (next: Page, tab: PlanTab = 'Overview') => {
    setPage(next)
    setMobileOpen(false)
    if (next === 'plan') setPlanTab(tab)
    const path = next === 'plan' && tab !== 'Overview' ? `/plan/${tab.toLowerCase().replace(' ', '-')}` : `/${next}`
    window.history.pushState({}, '', path)
  }
  const changePlanTab = (tab: PlanTab) => {
    setPlanTab(tab)
    const path = tab === 'Overview' ? '/plan' : `/plan/${tab.toLowerCase().replace(' ', '-')}`
    window.history.pushState({}, '', path)
  }
  const openTaskModal = (isRoutine = false) => {
    setNewTaskIsRoutine(isRoutine)
    setCreatedProjectId('')
    setCreatedGoalId('')
    setShowTaskModal(true)
  }
  const openGoalModal = (projectId = '') => {
    setGoalCreationProjectId(projectId)
    setCreationKind('Goals')
  }
  const addTask = (title: string, date: string, priority: Task['priority'], scheduledAt: string, projectId: string, goalId: string, isRoutine: boolean, recurrence: Recurrence) => {
    setTasks((current) => [...current, {
      id: crypto.randomUUID(), title, date, priority, scheduledAt,
      completed: false, createdAt: todayKey(), completedAt: '', projectId, goalId, isRoutine,
      recurrence: isRoutine ? recurrence : undefined,
      completedDates: isRoutine ? [] : undefined,
    }])
    setShowTaskModal(false)
  }
  const toggleTask = (id: string, occurrenceDate = todayKey()) => setTasks((current) => current.map((task) => {
    if (task.id !== id) return task
    if (task.isRoutine) {
      const completedDates = task.completedDates ?? []
      const isDone = completedDates.includes(occurrenceDate)
      return { ...task, completedDates: isDone ? completedDates.filter((date) => date !== occurrenceDate) : [...completedDates, occurrenceDate] }
    }
    return { ...task, completed: !task.completed, completedAt: task.completed ? '' : occurrenceDate }
  }))
  const addPlanItem = (kind: CollectionKind, name: string, projectId = '', deadline = '') => {
    const item = { id: crypto.randomUUID(), name, createdAt: todayKey() }
    if (kind === 'Projects') {
      setProjects((current) => [...current, { ...item, deadline: deadline || undefined }])
      setCreatedProjectId(item.id)
    } else {
      setGoals((current) => [...current, { ...item, projectId }])
      setCreatedGoalId(item.id)
    }
    setCreationKind(null)
  }
  const promptToInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    setInstallPrompt(null)
    if (choice.outcome === 'accepted') setAppInstalled(true)
  }
  const todayTasks = tasksForDate(tasks, projects, todayKey())
  const completeToday = todayTasks.filter((task) => task.completed).length

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="/today" onClick={(event) => { event.preventDefault(); navigate('today') }} aria-label="Pulse home">
          <span className="brand-mark"><span /></span><span>PULSE<span className="brand-os">OS</span></span>
        </a>
        <div className="workspace-label">YOUR SPACE</div>
        <nav className="primary-nav" aria-label="Primary navigation">
          {navItems.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`/${id}`} className={`nav-link ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(id) }}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === 'today' && todayTasks.length > 0 && <span className="nav-count">{todayTasks.length}</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {page !== 'today' && <div className="sidebar-note"><span className="note-spark"><Sparkles size={15} /></span><p>{dailyQuote}</p><span className="note-byline">DAILY NOTE</span></div>}
          <button className={`profile-button ${page === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}>
            <span className="avatar">P</span><span className="profile-copy"><strong>Your profile</strong><small>Personal space</small></span><MoreHorizontal size={18} />
          </button>
        </div>
      </aside>
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Personal space</span><ChevronRight size={14} /><strong>{page === 'plan' ? `Plan / ${planTab}` : navItems.find((item) => item.id === page)?.label ?? 'Settings'}</strong></div>
          <div className="top-actions">
            <button className="ask-top-button" aria-label="Ask Pulse" onClick={() => setShowAsk(true)}><Sparkles size={15} /> <span>Ask Pulse</span><kbd>⌘ K</kbd></button>
            <button className="icon-button settings-button" aria-label="Settings" onClick={() => navigate('settings')}><Settings size={18} /></button>
            <button className="avatar top-avatar" aria-label="Open profile settings" onClick={() => navigate('settings')}>P</button>
          </div>
        </header>

        <main className="page-content">
          {page === 'today' && <TodayPage tasks={todayTasks} completeToday={completeToday} toggleTask={toggleTask} dailyQuote={dailyQuote} onAddTask={() => openTaskModal()} onAsk={() => setShowAsk(true)} onViewTasks={() => navigate('plan', 'Tasks')} onSaveReflection={(text) => setReflections((current) => ({ ...current, [todayKey()]: text }))} />}
          {page === 'plan' && <PlanPage tab={planTab} setTab={changePlanTab} tasks={tasks} projects={projects} goals={goals} onAddTask={openTaskModal} onAddCollection={(kind) => kind === 'Goals' ? openGoalModal() : setCreationKind('Projects')} onToggleTask={toggleTask} search={taskSearch} setSearch={setTaskSearch} onAsk={() => setShowAsk(true)} />}
          {page === 'calendar' && <CalendarPage tasks={tasks} projects={projects} reflections={reflections} selectedDate={selectedDate} setSelectedDate={setSelectedDate} onSaveReflection={(date, text) => setReflections((current) => ({ ...current, [date]: text }))} onToggleTask={toggleTask} onAddTask={() => openTaskModal()} />}
          {page === 'insights' && <InsightsPage tasks={tasks} reflections={reflections} />}
          {page === 'settings' && <SettingsPage canInstall={Boolean(installPrompt)} isInstalled={appInstalled} onInstall={promptToInstall} />}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => navigate(id)} aria-current={page === id ? 'page' : undefined}><Icon size={20} strokeWidth={1.8} /><span>{label}</span></button>)}
      </nav>

      {showTaskModal && <TaskModal projects={projects} goals={goals} initialRoutine={newTaskIsRoutine} createdProjectId={createdProjectId} createdGoalId={createdGoalId} onCreateProject={() => setCreationKind('Projects')} onCreateGoal={openGoalModal} onClose={() => setShowTaskModal(false)} onAdd={addTask} />}
      {creationKind === 'Projects' && <ProjectModal onClose={() => setCreationKind(null)} onSave={(name, deadline) => addPlanItem('Projects', name, '', deadline)} />}
      {creationKind === 'Goals' && <GoalModal projects={projects} initialProjectId={goalCreationProjectId} onClose={() => setCreationKind(null)} onSave={(name, projectId) => addPlanItem('Goals', name, projectId)} />}
      {showAsk && <AskModal onClose={() => setShowAsk(false)} />}
    </div>
  )
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}</div>
}

function TodayPage({ tasks, completeToday, toggleTask, dailyQuote, onAddTask, onAsk, onViewTasks, onSaveReflection }: { tasks: TaskOccurrence[]; completeToday: number; toggleTask: (id: string, occurrenceDate?: string) => void; dailyQuote: string; onAddTask: () => void; onAsk: () => void; onViewTasks: () => void; onSaveReflection: (text: string) => void }) {
  const [reflectionOpen, setReflectionOpen] = useState(false)
  const localToday = new Date()
  const visibleTasks = tasks.slice(0, 3)
  const remaining = tasks.length - visibleTasks.length
  return <div className="today-page">
    <div className="today-heading-row">
      <div className="today-heading">
        <div className="eyebrow date-eyebrow"><span className="date-dot" />{formatDate(localToday, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <h1>Make today<br className="mobile-break" /> count<span className="period">.</span></h1>
        <p className="today-quote">{dailyQuote}</p>
      </div>
      <button className="button button-secondary quick-add-top" onClick={onAddTask}><Plus size={16} /> Add a task</button>
    </div>

    <section className="focus-section">
      <div className="section-heading"><div><div className="section-kicker"><span className="kicker-line" /> YOUR FOCUS</div><h2>Today, at a glance</h2></div><span className="task-count">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span></div>
      {tasks.length === 0 ? <div className="empty-focus">
        <div className="empty-illustration"><span className="empty-sun" /><span className="empty-hill hill-one" /><span className="empty-hill hill-two" /><Leaf className="empty-leaf" size={22} strokeWidth={1.4} /></div>
        <div className="empty-copy"><h3>A little room to breathe.</h3><p>What's one thing you want to get done today?</p><button className="button button-primary" onClick={onAddTask}><Plus size={16} /> Add a task</button></div>
      </div> : <div className="focus-list">
        {visibleTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => toggleTask(task.id, task.occurrenceDate)} />)}
        {remaining > 0 && <button className="view-all-link" onClick={onViewTasks}>View all {tasks.length} tasks <ArrowRight size={15} /></button>}
        <button className="add-task-inline" onClick={onAddTask}><Plus size={16} /> Add a task</button>
      </div>}
    </section>

    <div className="today-lower-grid">
      <section className="ask-panel">
        <div className="ask-panel-head"><span className="ask-orbit"><Sparkles size={17} /></span><span>THINKING PARTNER</span><span className="not-connected">SERVICE OFFLINE</span></div>
        <h2>Ask Pulse<span className="period">.</span></h2>
        <p>Bring an idea, a knot to untangle, or a plan that needs a first step.</p>
        <button className="ask-prompt" onClick={onAsk}><span>What would you like to work towards?</span><span className="send-circle"><ArrowUp size={17} /></span></button>
        <div className="connection-note"><span /> Planning service isn't connected</div>
      </section>
      <section className="day-summary">
        <div className="section-kicker"><span className="kicker-line" /> THE SMALL WINS</div>
        <h2>Steady is a<br />kind of progress.</h2>
        {tasks.length === 0 ? <p className="summary-empty">Your day takes shape when you add a task.</p> : <>
          <div className="completion-track"><span style={{ width: `${tasks.length ? completeToday / tasks.length * 100 : 0}%` }} /></div>
          <div className="summary-count"><strong>{completeToday}</strong><span>of {tasks.length} complete</span><span className="summary-check"><Check size={14} /></span></div>
        </>}
        <button className="reflection-link" onClick={() => setReflectionOpen((current) => !current)}><Heart size={15} /> How was today? <ArrowRight size={14} /></button>
        {reflectionOpen && <ReflectionInline onClose={() => setReflectionOpen(false)} onSave={onSaveReflection} />}
      </section>
    </div>
    <div className="today-signoff"><span>ONE DAY AT A TIME</span><span>{formatDate(localToday, { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
  </div>
}

function TaskRow({ task, index, context, toggleDisabled = false, onToggle }: { task: Task; index: number; context?: string; toggleDisabled?: boolean; onToggle: () => void }) {
  return <div className={`task-row ${task.completed ? 'task-completed' : ''}`}>
    <button className="task-check" disabled={toggleDisabled} onClick={onToggle} aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}>{task.completed ? <CheckCircle2 size={21} /> : <Circle size={21} />}</button>
    <span className="task-index">0{index + 1}</span>
    <div className="task-main"><strong>{task.title}</strong><div className="task-meta"><span className={`priority-dot priority-${task.priority}`} />{task.priority} priority{task.isRoutine && <span className="routine-label">ROUTINE</span>}{context && <><span className="meta-divider">·</span><span className="task-context">{context}</span></>}{task.scheduledAt && <><span className="meta-divider">·</span><Clock3 size={12} />{task.scheduledAt}</>}</div></div>
    {task.completed ? <span className="done-label">DONE</span> : <span className="task-date-label">{task.date === todayKey() ? 'TODAY' : formatDate(parseDate(task.date), { month: 'short', day: 'numeric' }).toUpperCase()}</span>}
  </div>
}

function ReflectionInline({ onClose, onSave }: { onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)
  return <form className="reflection-inline" onSubmit={(event) => { event.preventDefault(); onSave(text.trim()); setSaved(true) }}>
    <textarea aria-label="Daily reflection" placeholder="A thought to carry forward…" value={text} onChange={(event) => { setText(event.target.value); setSaved(false) }} />
    <div><span>{saved ? 'Saved on this device' : 'Only you can see this'}</span><button type="submit" disabled={!text.trim()}>{saved ? 'Saved' : 'Save'} <Check size={13} /></button><button type="button" aria-label="Close reflection" onClick={onClose}><X size={14} /></button></div>
  </form>
}

function PlanPage({ tab, setTab, tasks, projects, goals, onAddTask, onAddCollection, onToggleTask, search, setSearch, onAsk }: { tab: PlanTab; setTab: (tab: PlanTab) => void; tasks: Task[]; projects: Project[]; goals: Goal[]; onAddTask: (isRoutine?: boolean) => void; onAddCollection: (kind: CollectionKind) => void; onToggleTask: (id: string, occurrenceDate?: string) => void; search: string; setSearch: (value: string) => void; onAsk: () => void }) {
  const tabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Tasks', 'Routines']
  const filteredTasks = tasks.filter((task) => task.title.toLowerCase().includes(search.toLowerCase()))
  const routineTasks = tasks.filter((task) => task.isRoutine)
  const taskForToday = (task: Task): Task | TaskOccurrence => task.isRoutine ? tasksForDate([task], projects, todayKey())[0] ?? { ...task, completed: false, completedAt: '' } : task
  const collectionKind: CollectionKind | null = tab === 'Goals' || tab === 'Projects' ? tab : null
  const action = tab === 'Tasks' ? <button className="button button-primary" onClick={() => onAddTask()}><Plus size={16} /> New task</button> : tab === 'Routines' ? <button className="button button-primary" onClick={() => onAddTask(true)}><Plus size={16} /> New routine</button> : collectionKind ? <button className="button button-primary" onClick={() => onAddCollection(collectionKind)}><Plus size={16} /> Create {collectionKind === 'Goals' ? 'a goal' : 'a project'}</button> : undefined
  const taskContext = (task: Task) => {
    const goal = goals.find((item) => item.id === task.goalId)
    const project = projects.find((item) => item.id === (goal?.projectId || task.projectId))
    return [project?.name, goal?.name].filter(Boolean).join(' / ')
  }
  const projectTasks = (projectId: string) => tasks.filter((task) => task.projectId === projectId || goals.some((goal) => goal.id === task.goalId && goal.projectId === projectId))
  const projectTaskCount = (projectId: string) => projectTasks(projectId).length
  return <div className="standard-page plan-page">
    <PageHeading eyebrow="MAKE SPACE FOR WHAT MATTERS" title="Plan" subtitle="Turn your intentions into progress." action={action} />
    <div className="plan-tabs" role="tablist" aria-label="Plan sections">
      {tabs.map((item) => <button role="tab" aria-selected={tab === item} className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}</button>)}
      <button className={`tab-ai ${tab === 'Ask Pulse' ? 'active' : ''}`} onClick={() => { setTab('Ask Pulse'); onAsk() }}><Sparkles size={14} /> Ask Pulse</button>
    </div>
    {tab === 'Overview' && <div className="plan-overview">
      <button className="plan-ai-banner" onClick={onAsk}><span className="banner-icon"><Sparkles size={19} /></span><span className="banner-copy"><strong>Start with an intention</strong><small>Think it through with Pulse, one step at a time.</small></span><span className="banner-cta">Ask Pulse <ArrowRight size={15} /></span></button>
      <div className="overview-columns">
        <section className="overview-section">
          <div className="overview-title"><div><span className="section-kicker">YOUR DIRECTION</span><h2>Projects & goals</h2></div><span className="subtle-count">{projects.length + goals.length}</span></div>
          {projects.length + goals.length === 0 ? <><div className="plan-empty-row"><span className="outline-symbol warm"><FolderKanban size={17} /></span><div><strong>No projects yet</strong><small>Start with a larger effort or create an independent goal.</small></div><button onClick={() => setTab('Projects')} aria-label="Open projects"><ArrowRight size={16} /></button></div><div className="plan-empty-row"><span className="outline-symbol"><Target size={17} /></span><div><strong>No goals yet</strong><small>Goals can belong to a project or stand on their own.</small></div><button onClick={() => setTab('Goals')} aria-label="Open goals"><ArrowRight size={16} /></button></div></> : <>
            {projects.slice(0, 3).map((project) => <div className="hierarchy-project" key={project.id}><span className="outline-symbol warm"><FolderKanban size={17} /></span><div><strong>{project.name}</strong><small>{goals.filter((goal) => goal.projectId === project.id).length} goals · {projectTaskCount(project.id)} tasks</small>{goals.filter((goal) => goal.projectId === project.id).length > 0 && <small className="hierarchy-children">{goals.filter((goal) => goal.projectId === project.id).map((goal) => goal.name).join(' · ')}</small>}</div></div>)}
            {goals.filter((goal) => !goal.projectId || !projects.some((project) => project.id === goal.projectId)).slice(0, 3).map((goal) => <div className="plan-empty-row" key={goal.id}><span className="outline-symbol"><Target size={17} /></span><div><strong>{goal.name}</strong><small>Independent goal · {tasks.filter((task) => task.goalId === goal.id).length} tasks</small></div></div>)}
          </>}
        </section>
      </div>
      <section className="recent-tasks"><div className="overview-title"><div><span className="section-kicker">KEEP IT MOVING</span><h2>Tasks</h2></div><button className="text-action" onClick={() => setTab('Tasks')}>View all <ArrowRight size={14} /></button></div>{tasks.length === 0 ? <div className="tasks-overview-empty"><ListTodo size={18} /><span>Nothing on your list yet.</span><button onClick={() => onAddTask()}>Add a task <Plus size={14} /></button></div> : tasks.slice(0, 3).map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={Boolean(task.isRoutine && !taskOccursOn(task, todayKey(), projects))} onToggle={() => onToggleTask(task.id, todayKey())} />)}</section>
    </div>}
    {tab === 'Tasks' && <section className="tasks-full"><div className="task-toolbar"><label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" /></label><span className="task-total">{filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}</span></div>{filteredTasks.length === 0 ? <EmptyCollection icon={<ListTodo size={22} />} title={search ? 'No matching tasks.' : 'Nothing on your list yet.'} text={search ? 'Try a different search.' : 'Give your next step somewhere to land.'} action={!search && <button className="button button-secondary" onClick={() => onAddTask()}><Plus size={15} /> Add a task</button>} /> : <div className="task-table">{filteredTasks.map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={Boolean(task.isRoutine && !taskOccursOn(task, todayKey(), projects))} onToggle={() => onToggleTask(task.id, todayKey())} />)}</div>}</section>}
    {tab === 'Goals' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">YOUR OWN PACE</span><h2>Goals worth growing.</h2><p>Choose a direction and, if it helps, connect it to a larger project.</p></div></div>{goals.length === 0 ? <EmptyCollection icon={<Target size={22} />} title="No goals yet." text="Goals can belong to a project or stand on their own." action={<button className="button button-primary" onClick={() => onAddCollection('Goals')}><Plus size={15} /> Create a goal</button>} /> : <div className="collection-items">{goals.map((goal) => <div className="collection-item" key={goal.id}><span className="collection-item-icon"><Target size={17} /></span><span className="collection-item-copy"><strong>{goal.name}</strong><small>{projects.find((project) => project.id === goal.projectId)?.name ?? 'Independent goal'} · {tasks.filter((task) => task.goalId === goal.id).length} tasks</small></span><span className="collection-item-kind">GOAL</span></div>)}</div>}</section>}
    {tab === 'Projects' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">THE BIG PICTURE</span><h2>Projects</h2><p>Projects hold related goals and the tasks that move them forward.</p></div></div>{projects.length === 0 ? <EmptyCollection icon={<FolderKanban size={22} />} title="No projects yet." text="Projects can stand on their own. Goals can also remain independent." action={<button className="button button-primary" onClick={() => onAddCollection('Projects')}><Plus size={15} /> Create a project</button>} /> : <div className="project-list">{projects.map((project) => {
      const projectGoals = goals.filter((goal) => goal.projectId === project.id)
      const taskItems = projectTasks(project.id)
      const completedCount = taskItems.filter((task) => task.isRoutine ? task.completedDates?.includes(todayKey()) : task.completed).length
      const taskProgress = taskItems.length ? Math.round(completedCount / taskItems.length * 100) : 0
      const deadlineDate = project.deadline ? parseDate(project.deadline) : null
      const createdDate = parseDate(project.createdAt)
      const totalDays = deadlineDate ? Math.max(1, Math.ceil((deadlineDate.getTime() - createdDate.getTime()) / 86400000)) : 0
      const daysLeft = deadlineDate ? Math.ceil((deadlineDate.getTime() - parseDate(todayKey()).getTime()) / 86400000) : null
      const elapsedDays = daysLeft === null ? 0 : Math.min(totalDays, Math.max(0, totalDays - daysLeft))
      const timeProgress = totalDays ? Math.round(elapsedDays / totalDays * 100) : 0
      return <section className="project-group" key={project.id}>
        <div className="project-group-heading"><span className="collection-item-icon warm-project"><FolderKanban size={17} /></span><div><strong>{project.name}</strong><small>{projectGoals.length} goals · {taskItems.length} tasks</small></div></div>
        <div className="project-progress">
          <div className="project-progress-heading"><span>Task progress</span><strong>{completedCount} / {taskItems.length} complete</strong></div>
          <div className="project-progress-track"><span style={{ width: `${taskProgress}%` }} /></div>
          <div className="project-time-heading"><span>Time</span><strong>{daysLeft === null ? 'No deadline set' : daysLeft < 0 ? `${Math.abs(daysLeft)} days overdue` : `${daysLeft} days remaining`}</strong>{deadlineDate && <small>Due {formatDate(deadlineDate, { month: 'short', day: 'numeric', year: 'numeric' })}</small>}</div>
          {deadlineDate && <div className="project-progress-track time-track"><span style={{ width: `${timeProgress}%` }} /></div>}
        </div>
        {projectGoals.length === 0 ? <p className="project-no-goals">No goals in this project yet.</p> : projectGoals.map((goal) => <div className="nested-goal-row" key={goal.id}><span className="nested-goal-mark"><Target size={14} /></span><div><strong>{goal.name}</strong><small>{tasks.filter((task) => task.goalId === goal.id).length} tasks</small></div></div>)}
      </section>
    })}</div>}</section>}
    {tab === 'Routines' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">REPEATABLE TASKS</span><h2>Routines</h2><p>Routines appear on their scheduled dates and can still belong to a project or goal.</p></div></div>{routineTasks.length === 0 ? <EmptyCollection icon={<Clock3 size={22} />} title="No routines yet." text="Create a task and mark it as a routine. It can still be assigned to a project and goal." action={<button className="button button-primary" onClick={() => onAddTask(true)}><Plus size={15} /> Create a routine</button>} /> : <div className="task-table">{routineTasks.map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={!taskOccursOn(task, todayKey(), projects)} onToggle={() => onToggleTask(task.id, todayKey())} />)}</div>}</section>}
  </div>
}

function EmptyCollection({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="collection-empty"><span className="collection-empty-icon">{icon}</span><h3>{title}</h3><p>{text}</p>{action}</div>
}

function CalendarPage({ tasks: taskTemplates, projects, reflections, selectedDate, setSelectedDate, onSaveReflection, onToggleTask, onAddTask }: { tasks: Task[]; projects: Project[]; reflections: Record<string, string>; selectedDate: string; setSelectedDate: (date: string) => void; onSaveReflection: (date: string, text: string) => void; onToggleTask: (id: string, occurrenceDate?: string) => void; onAddTask: () => void }) {
  const [monthOffset, setMonthOffset] = useState(0)
  const [view, setView] = useState<'Month' | 'Week' | 'Day'>('Month')
  const base = new Date()
  const monthDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  const selectedDateObj = parseDate(selectedDate)
  const monthLabel = formatDate(view === 'Month' ? monthDate : selectedDateObj, { month: 'long', year: 'numeric' })
  const startOffset = (monthDate.getDay() + 6) % 7
  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate()
  const weekStart = new Date(selectedDateObj)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const weekDates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart)
    date.setDate(weekStart.getDate() + index)
    return { date, key: todayKey(date) }
  })
  const calendarCells = Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - startOffset + 1
    if (day < 1 || day > daysInMonth) return null
    const key = todayKey(new Date(monthDate.getFullYear(), monthDate.getMonth(), day))
    return { day, key }
  })
  const visibleDates = [...new Set([selectedDate, ...weekDates.map((day) => day.key), ...calendarCells.flatMap((cell) => cell ? [cell.key] : [])])]
  const tasks: TaskOccurrence[] = [...taskTemplates.filter((task) => !task.isRoutine).map((task) => ({ ...task, occurrenceDate: task.date })), ...taskTemplates.filter((task) => task.isRoutine).flatMap((task) => visibleDates.flatMap((date) => tasksForDate([task], projects, date)))]
  const selectedTasks = tasks.filter((task) => task.date === selectedDate)
  const completedOnDate = taskTemplates.filter((task) => task.isRoutine ? task.completedDates?.includes(selectedDate) : task.completedAt === selectedDate)
  const weekDays = weekDates.map((day) => ({ ...day, count: tasks.filter((task) => task.date === day.key).length }))
  const goToToday = () => { setMonthOffset(0); setSelectedDate(todayKey()) }
  const moveCalendar = (direction: number) => {
    if (view === 'Month') setMonthOffset((current) => current + direction)
    else {
      const nextDate = new Date(selectedDateObj)
      nextDate.setDate(nextDate.getDate() + direction * (view === 'Week' ? 7 : 1))
      setSelectedDate(todayKey(nextDate))
    }
  }
  return <div className="standard-page calendar-page">
    <PageHeading eyebrow="MAKE TIME FOR IT" title="Calendar" subtitle="A clear view of what has a place in your day." action={<button className="button button-primary" onClick={onAddTask}><Plus size={16} /> Add commitment</button>} />
    <section className="calendar-shell">
      <div className="calendar-toolbar"><div className="month-navigation"><button className="icon-button" aria-label={view === 'Month' ? 'Previous month' : view === 'Week' ? 'Previous week' : 'Previous day'} onClick={() => moveCalendar(-1)}><ChevronLeft size={18} /></button><h2>{monthLabel}</h2><button className="icon-button" aria-label={view === 'Month' ? 'Next month' : view === 'Week' ? 'Next week' : 'Next day'} onClick={() => moveCalendar(1)}><ChevronRight size={18} /></button><button className="today-button" onClick={goToToday}>Today</button></div><div className="view-switch" role="group" aria-label="Calendar view">{(['Month', 'Week', 'Day'] as const).map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item}</button>)}</div></div>
      {view === 'Month' ? <><div className="calendar-weekdays">{['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{calendarCells.map((cell, index) => cell ? <button key={cell.key} className={`calendar-day ${selectedDate === cell.key ? 'selected' : ''} ${cell.key === todayKey() ? 'is-today' : ''}`} onClick={() => setSelectedDate(cell.key)}><span className="calendar-day-number">{cell.day}</span><span className="calendar-dots">{tasks.filter((task) => task.date === cell.key).slice(0, 3).map((task) => <i key={task.id} className={task.scheduledAt ? 'scheduled-dot' : 'due-dot'} title={task.scheduledAt ? 'Scheduled task' : 'Due date, not scheduled'} />)}</span></button> : <div className="calendar-day blank" key={`blank-${index}`} />)}</div><div className="calendar-legend"><span><i className="scheduled-dot" /> Scheduled</span><span><i className="due-dot" /> Due, unscheduled</span></div></> : view === 'Week' ? <div className="week-view"><div className="week-day-strip">{weekDays.map(({ date, key, count }) => <button key={key} className={selectedDate === key ? 'active' : ''} onClick={() => setSelectedDate(key)}><span>{formatDate(date, { weekday: 'short' })}</span><strong>{formatDate(date, { day: 'numeric' })}</strong><small>{count ? `${count} ${count === 1 ? 'task' : 'tasks'}` : '—'}</small></button>)}</div><div className="week-agenda">{selectedTasks.length === 0 ? <div className="agenda-empty"><span className="agenda-rule" /><div><strong>A little open space.</strong><p>No commitments for {formatDate(selectedDateObj, { weekday: 'long' })}.</p></div></div> : selectedTasks.map((task) => <div className="agenda-item" key={task.id}><span className={`agenda-item-dot ${task.scheduledAt ? 'scheduled' : ''}`} /><div><strong>{task.title}</strong><small>{task.scheduledAt ? `Scheduled · ${task.scheduledAt}` : 'Due date · not scheduled'}</small></div><span className="agenda-item-status">{task.completed ? 'COMPLETE' : 'TASK'}</span></div>)}</div></div> : <div className="agenda-view"><div className="agenda-date"><span>{formatDate(selectedDateObj, { weekday: 'long' })}</span><strong>{formatDate(selectedDateObj, { day: '2-digit' })}</strong><small>{formatDate(selectedDateObj, { month: 'long', year: 'numeric' })}</small></div><div className="agenda-items">{selectedTasks.length === 0 ? <div className="agenda-empty"><span className="agenda-rule" /><div><strong>A little open space.</strong><p>No commitments for this day.</p></div></div> : selectedTasks.map((task) => <div className="agenda-item" key={task.id}><span className={`agenda-item-dot ${task.scheduledAt ? 'scheduled' : ''}`} /><div><strong>{task.title}</strong><small>{task.scheduledAt ? `Scheduled · ${task.scheduledAt}` : 'Due date · not scheduled'}</small></div><span className="agenda-item-status">{task.completed ? 'COMPLETE' : 'TASK'}</span></div>)}</div></div>}
    </section>
    <SelectedDayHistory key={selectedDate} date={selectedDate} scheduledTasks={selectedTasks} completedTasks={completedOnDate} reflection={reflections[selectedDate] ?? ''} onToggleTask={onToggleTask} onSave={(text) => onSaveReflection(selectedDate, text)} />
    <div className="calendar-footnote"><span className="footnote-icon"><Clock3 size={15} /></span><p>Due dates and scheduled time are different. Nothing gets a calendar slot unless you choose one.</p></div>
  </div>
}

function SelectedDayHistory({ date, scheduledTasks, completedTasks, reflection, onToggleTask, onSave }: { date: string; scheduledTasks: TaskOccurrence[]; completedTasks: Task[]; reflection: string; onToggleTask: (id: string, occurrenceDate?: string) => void; onSave: (text: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(reflection)
  const selectedDate = parseDate(date)
  return <section className="selected-day-history" aria-label="Selected day history">
    <div className="day-history-heading"><div><span className="section-kicker">DAY IN REVIEW</span><h2>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</h2></div><span className="day-history-count">{completedTasks.length} completed</span></div>
    <section className="selected-day-tasks"><div className="day-history-section-heading"><ListTodo size={16} /><h3>Tasks for this day</h3></div>{scheduledTasks.length === 0 ? <p className="day-history-empty">No tasks scheduled or due this day.</p> : <div className="task-table">{scheduledTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => onToggleTask(task.id, date)} />)}</div>}</section>
    <div className="day-history-columns">
      <section className="day-history-section"><div className="day-history-section-heading"><CheckCircle2 size={16} /><h3>Done that day</h3></div>{completedTasks.length === 0 ? <p className="day-history-empty">No tasks marked complete on this date.</p> : <ul className="completed-day-list">{completedTasks.map((task) => <li key={task.id}><CheckCircle2 size={16} /><span>{task.title}</span>{task.isRoutine && <small>ROUTINE</small>}</li>)}</ul>}</section>
      <section className="day-history-section reflection-day-section"><div className="day-history-section-heading"><Heart size={16} /><h3>Reflection</h3>{!editing && <button className="text-action" onClick={() => { setDraft(reflection); setEditing(true) }}>{reflection ? 'Edit' : 'Add'}</button>}</div>{editing ? <form className="day-reflection-form" onSubmit={(event) => { event.preventDefault(); onSave(draft.trim()); setEditing(false) }}><textarea aria-label="Reflection for selected date" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="A thought to carry forward…" /><div><span>Saved on this device</span><button className="button button-primary" type="submit" disabled={!draft.trim()}>Save reflection</button><button className="button button-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button></div></form> : reflection ? <p className="day-reflection-text">{reflection}</p> : <p className="day-history-empty">No reflection saved for this date.</p>}</section>
    </div>
  </section>
}

function InsightsPage({ tasks, reflections }: { tasks: Task[]; reflections: Record<string, string> }) {
  const [period, setPeriod] = useState<'Week' | 'Month'>('Week')
  const days = useMemo(() => Array.from({ length: period === 'Week' ? 7 : 30 }, (_, index) => {
    const date = new Date(); date.setDate(date.getDate() - (period === 'Week' ? 6 : 29) + index)
    return { key: todayKey(date), label: formatDate(date, { weekday: period === 'Week' ? 'short' : undefined, day: period === 'Week' ? undefined : 'numeric' }) }
  }), [period])
  const completedDates = tasks.flatMap((task) => task.isRoutine ? task.completedDates ?? [] : task.completedAt ? [task.completedAt] : [])
  const perDay = days.map((day) => completedDates.filter((date) => date === day.key).length)
  const max = Math.max(...perDay, 1)
  const hasActivity = completedDates.length > 0
  return <div className="standard-page insights-page">
    <PageHeading eyebrow="NOTICE THE DISTANCE" title="Insights" subtitle="Progress is easier to see when you pause long enough to look." />
    <div className="insights-tabs" role="tablist" aria-label="Insight period">{(['Week', 'Month'] as const).map((item) => <button key={item} role="tab" aria-selected={period === item} className={period === item ? 'active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div>
    <section className="insight-section"><div className="insight-section-heading"><div><span className="section-kicker">A SMALL MEASURE OF MOMENTUM</span><h2>Completed tasks</h2></div>{hasActivity && <span className="insight-total"><strong>{completedDates.length}</strong> {completedDates.length === 1 ? 'task' : 'tasks'}</span>}</div>
      {hasActivity ? <div className="chart-area"><div className="chart-y-labels"><span>{max}</span><span>{Math.ceil(max / 2)}</span><span>0</span></div><div className="chart-bars">{days.map((day, index) => <div className="chart-column" key={day.key}><div className="chart-bar-track"><span style={{ height: `${perDay[index] ? Math.max(12, perDay[index] / max * 100) : 0}%` }} /></div><span className="chart-label">{day.label}</span></div>)}</div></div> : <div className="insights-empty"><span className="insights-empty-icon"><Activity size={19} /></span><div><strong>No activity recorded yet.</strong><p>When you complete tasks, a picture of your momentum will start to take shape.</p></div></div>}
    </section>
    <section className="insight-section reflection-history"><div className="insight-section-heading"><div><span className="section-kicker">LOOKING BACK, GENTLY</span><h2>Reflections</h2></div><Heart size={17} className="muted-icon" /></div>{Object.keys(reflections).filter((key) => reflections[key].trim()).length === 0 ? <div className="insights-empty"><span className="insights-empty-icon warm-icon"><Heart size={18} /></span><div><strong>No reflections yet.</strong><p>A few honest words can be enough. There's no need to make a habit of it.</p></div></div> : Object.entries(reflections).filter(([, text]) => text.trim()).sort(([a], [b]) => b.localeCompare(a)).map(([date, text]) => <div className="reflection-entry" key={date}><span>{formatDate(parseDate(date), { month: 'short', day: 'numeric' })}</span><p>{text}</p></div>)}</section>
    <div className="insights-data-note"><span>DATA NOTE</span><p>Only activity recorded in this space is shown. No time tracking or goal data is connected.</p></div>
  </div>
}

function SettingsPage({ canInstall, isInstalled, onInstall }: { canInstall: boolean; isInstalled: boolean; onInstall: () => void }) {
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  return <div className="standard-page settings-page"><PageHeading eyebrow="MAKE IT YOURS" title="Settings" subtitle="A few details about your space." /><section className="settings-list">
    <div className="settings-row"><span className="settings-row-icon"><Download size={18} /></span><div><strong>Install PULSE OS</strong><small>{isInstalled ? 'PULSE is installed on this device.' : 'Keep your daily workspace close at hand.'}</small></div>{isInstalled ? <span className="settings-status">INSTALLED</span> : <button className="button button-secondary install-button" onClick={() => canInstall ? onInstall() : setShowInstallHelp((current) => !current)}>{canInstall ? 'Install app' : 'How to install'}</button>}</div>
    {showInstallHelp && !canInstall && <div className="install-help" role="status"><strong>Add PULSE to your Home Screen</strong><p>On iPhone or iPad, open the browser Share menu and choose “Add to Home Screen.” On Android or desktop, open the browser menu and choose “Install app” or “Install PULSE OS.” Use the HTTPS site for installation.</p></div>}
    <div className="settings-row"><span className="settings-row-icon"><span className="avatar">P</span></span><div><strong>Personal space</strong><small>Profile details are not connected yet.</small></div><span className="settings-status">LOCAL PREVIEW</span></div><div className="settings-row"><span className="settings-row-icon"><Leaf size={18} /></span><div><strong>Appearance</strong><small>Light, quiet, and ready for the day.</small></div><span className="settings-status">LIGHT</span></div><div className="settings-row"><span className="settings-row-icon"><Sparkles size={18} /></span><div><strong>AI planning</strong><small>Connect the planning service to work with Pulse.</small></div><span className="settings-status offline-status">NOT CONNECTED</span></div><div className="settings-row"><span className="settings-row-icon"><Settings size={18} /></span><div><strong>Data & privacy</strong><small>Prototype data is stored in this browser only.</small></div><span className="settings-status">ON THIS DEVICE</span></div></section><div className="settings-version">PULSE OS <span>·</span> UI PREVIEW</div></div>
}

function TaskModal({ projects, goals, initialRoutine, createdProjectId, createdGoalId, onCreateProject, onCreateGoal, onClose, onAdd }: { projects: Project[]; goals: Goal[]; initialRoutine: boolean; createdProjectId: string; createdGoalId: string; onCreateProject: () => void; onCreateGoal: (projectId?: string) => void; onClose: () => void; onAdd: (title: string, date: string, priority: Task['priority'], scheduledAt: string, projectId: string, goalId: string, isRoutine: boolean, recurrence: Recurrence) => void }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayKey())
  const [priority, setPriority] = useState<Task['priority']>('medium')
  const [scheduled, setScheduled] = useState(false)
  const [time, setTime] = useState('09:00')
  const [projectId, setProjectId] = useState('')
  const [goalId, setGoalId] = useState('')
  const [isRoutine, setIsRoutine] = useState(initialRoutine)
  const [recurrence, setRecurrence] = useState<Recurrence>('daily')
  useEffect(() => { if (createdProjectId) setProjectId(createdProjectId) }, [createdProjectId])
  useEffect(() => { if (createdGoalId) setGoalId(createdGoalId) }, [createdGoalId])
  const selectedGoal = goals.find((goal) => goal.id === goalId)
  const selectedProjectId = selectedGoal?.projectId || projectId
  const selectedProject = projects.find((project) => project.id === selectedProjectId)
  const availableGoals = goals.filter((goal) => !selectedProjectId || goal.projectId === selectedProjectId)
  useEffect(() => { if (selectedProject?.deadline && date > selectedProject.deadline) setDate(selectedProject.deadline) }, [date, selectedProject])
  const submit = (event: FormEvent) => { event.preventDefault(); if (title.trim()) onAdd(title.trim(), selectedProject?.deadline && date > selectedProject.deadline ? selectedProject.deadline : date, priority, scheduled ? new Date(`2000-01-01T${time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '', selectedProjectId, goalId, isRoutine, recurrence) }
  return <Modal onClose={onClose}>
    <form className="modal-content" onSubmit={submit}><div className="modal-eyebrow">{isRoutine ? 'A REPEATABLE NEXT STEP' : 'A SMALL NEXT STEP'}</div><div className="modal-title-row"><h2>{isRoutine ? 'Add a routine' : 'Add a task'}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <label className="form-field"><span>What needs doing?</span><input autoFocus maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give it a clear name" /></label>
      <div className="form-columns"><label className="form-field"><span>{isRoutine ? 'Starts on' : 'Due date'}{selectedProject?.deadline && <small className="field-hint">Project deadline: {formatDate(parseDate(selectedProject.deadline), { month: 'short', day: 'numeric', year: 'numeric' })}</small>}</span><input type="date" max={selectedProject?.deadline} value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="form-field"><span>Priority</span><select value={priority} onChange={(event) => setPriority(event.target.value as Task['priority'])}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div>
      <div className="form-columns hierarchy-fields"><div className="form-field"><div className="field-label-row"><span id="task-project-label">Project</span>{projects.length === 0 && <button className="field-action" type="button" onClick={onCreateProject}><Plus size={12} /> Create project</button>}</div><select aria-labelledby="task-project-label" value={selectedProjectId} onChange={(event) => { if (event.target.value === '__create_project__') { onCreateProject(); return } setProjectId(event.target.value); setGoalId('') }}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}<option value="__create_project__">+ Create a project...</option></select></div><div className="form-field"><div className="field-label-row"><span id="task-goal-label">Goal</span>{availableGoals.length === 0 && <button className="field-action" type="button" onClick={() => onCreateGoal(selectedProjectId)}><Plus size={12} /> Create goal</button>}</div><select aria-labelledby="task-goal-label" value={goalId} onChange={(event) => { if (event.target.value === '__create_goal__') { onCreateGoal(selectedProjectId); return } const nextGoal = goals.find((goal) => goal.id === event.target.value); setGoalId(event.target.value); if (nextGoal?.projectId) setProjectId(nextGoal.projectId) }}><option value="">No goal</option>{availableGoals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}<option value="__create_goal__">+ Create a goal...</option></select></div></div>
      <label className="schedule-toggle"><input type="checkbox" checked={isRoutine} onChange={(event) => setIsRoutine(event.target.checked)} /><span className="custom-checkbox"><Check size={12} /></span><span><strong>Repeatable routine</strong><small>This task stays linked to its project or goal.</small></span></label>
      {isRoutine && <label className="form-field routine-frequency"><span>Repeat</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value as Recurrence)}><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select><small className="field-hint">Weekly and monthly routines use this task's start day.</small></label>}
      <label className="schedule-toggle"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /><span className="custom-checkbox"><Check size={12} /></span><span><strong>Give it a time</strong><small>A due date alone won't put this on your calendar.</small></span></label>
      {scheduled && <label className="form-field time-field"><span>Scheduled time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>}
      <div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={!title.trim()}><Plus size={15} /> {isRoutine ? 'Add routine' : 'Add task'}</button></div>
    </form>
  </Modal>
}

function ProjectModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string, deadline: string) => void }) {
  const [name, setName] = useState('')
  const [deadline, setDeadline] = useState('')
  return <Modal onClose={onClose}><form className="modal-content" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim(), deadline) }}><div className="modal-eyebrow">THE BIGGER PICTURE</div><div className="modal-title-row"><h2>Create a project</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><label className="form-field"><span>Project name</span><input autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Name the larger effort" /></label><label className="form-field"><span>Project deadline <small className="field-hint">Optional. Tasks in this project can’t be due after it.</small></span><input type="date" min={todayKey()} value={deadline} onChange={(event) => setDeadline(event.target.value)} /></label><div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!name.trim()}><Plus size={15} /> Create project</button></div></form></Modal>
}

function GoalModal({ projects, initialProjectId, onClose, onSave }: { projects: Project[]; initialProjectId: string; onClose: () => void; onSave: (name: string, projectId: string) => void }) {
  const [name, setName] = useState('')
  const [projectId, setProjectId] = useState(initialProjectId)
  return <Modal onClose={onClose}><form className="modal-content" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim(), projectId) }}><div className="modal-eyebrow">GIVE AN INTENTION A PLACE</div><div className="modal-title-row"><h2>Create a goal</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><label className="form-field"><span>Goal name</span><input autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="What are you moving towards?" /></label><label className="form-field"><span>Project</span><select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Independent goal</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!name.trim()}><Plus size={15} /> Create goal</button></div></form></Modal>
}

type ChatMessage = { id: string; role: 'user' | 'notice'; text: string }

function AskModal({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const chatEndRef = useRef<HTMLDivElement>(null)
  useEffect(() => { chatEndRef.current?.scrollIntoView({ block: 'end' }) }, [messages])
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  const sendMessage = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    setMessages((current) => [...current,
      { id: crypto.randomUUID(), role: 'user', text },
      { id: crypto.randomUUID(), role: 'notice', text: 'Pulse AI is not connected in this preview. This message was not sent.' },
    ])
    setDraft('')
  }
  const startPrompt = (text: string) => setDraft(text)
  return <div className="ask-chat-shell" role="dialog" aria-modal="true" aria-label="Ask Pulse chat">
    <header className="chat-header"><div className="chat-header-left"><span className="ask-orbit large-orbit"><Sparkles size={19} /></span><div className="chat-title"><strong>Ask Pulse</strong><span><i />AI service unavailable</span></div></div><div className="chat-header-actions"><button className="chat-new-button" onClick={() => { setMessages([]); setDraft('') }}><Plus size={15} /><span>New chat</span></button><button className="icon-button" aria-label="Close chat" onClick={onClose}><X size={20} /></button></div></header>
    <main className={`chat-scroll ${messages.length === 0 ? 'chat-scroll-empty' : ''}`}>
      {messages.length === 0 ? <div className="chat-welcome"><span className="chat-welcome-mark"><Sparkles size={21} /></span><div className="eyebrow">A THOUGHT, A QUESTION, A PLACE TO BEGIN</div><h1>What are we<br />working towards?</h1><p>Start with whatever’s on your mind. We can shape the next step together.</p><div className="chat-starters"><button onClick={() => startPrompt('Help me turn an intention into a clear first step.')}>Find a first step <ArrowRight size={14} /></button><button onClick={() => startPrompt('Help me think through a project I want to start.')}>Think through a project <ArrowRight size={14} /></button><button onClick={() => startPrompt('Help me make a realistic plan for today.')}>Plan my day <ArrowRight size={14} /></button></div></div> : <div className="chat-thread">{messages.map((message) => message.role === 'user' ? <div className="chat-message chat-user-message" key={message.id}><div className="chat-user-bubble">{message.text}</div><span className="chat-user-avatar">P</span></div> : <div className="chat-offline-notice" key={message.id} role="status"><Sparkles size={15} /><span>{message.text}</span></div>)}<div ref={chatEndRef} /></div>}
    </main>
    <form className="chat-composer-area" onSubmit={sendMessage}><div className="chat-composer-wrap"><textarea aria-label="Message Pulse" autoFocus rows={1} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} placeholder="Message Pulse…" /><button className="chat-send-button" type="submit" aria-label="Send message" disabled={!draft.trim()}><ArrowUp size={18} /></button></div><div className="chat-composer-status"><span><i />Your conversation stays in this window and is not sent.</span><span>AI service unavailable</span></div></form>
  </div>
}

function Modal({ children, onClose, wide = false }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className={`modal-dialog ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">{children}</div></div>
}

export default App