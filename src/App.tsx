import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowRight, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronLeft,
  ChevronRight, Circle, Clock3, Compass, FolderKanban, Heart, Leaf,
  Download, ListTodo, Menu, MoreHorizontal, Plus, Search, Settings, Sparkles, Target, Trash2, X,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { Capacitor } from '@capacitor/core'
import DeepWorkTimer from './DeepWorkTimer'
import { parseSuggestedPlan, validPlanDate, type SuggestedPlan } from './chat-plan'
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
  repeatDays?: number[]
  completedDates?: string[]
  endDate?: string
}
type Recurrence = 'daily' | 'weekly' | 'monthly' | 'weekdays'
type TaskOccurrence = Task & { occurrenceDate: string }
type CollectionKind = 'Goals' | 'Projects'
type PlanItem = { id: string; name: string; createdAt: string }
type Profile = { name: string; email: string; timeZone: string }
type Project = PlanItem & { startDate?: string; endDate?: string; deadline?: string }
type Goal = PlanItem & { projectId: string; startDate?: string; endDate?: string }
type LegacyCollections = { Goals: PlanItem[]; Projects: PlanItem[]; Routines: PlanItem[] }
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}
type DeleteConfirmation = { title: string; message: string; onConfirm: () => void }

const isNativeApp = Capacitor.isNativePlatform()
const nativeAiMessage = 'Ask Pulse is available on the web. This Android preview is not connected to the AI server.'

const navItems: { id: Page; label: string; icon: typeof Compass }[] = [
  { id: 'today', label: 'Today', icon: CheckCircle2 },
  { id: 'plan', label: 'Plan', icon: Compass },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'insights', label: 'Insights', icon: Activity },
]
const mobileNavItems: { id: Page; label: string; icon: typeof Compass }[] = [
  ...navItems,
  { id: 'settings', label: 'Settings', icon: Settings },
]
const planTabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Tasks', 'Routines', 'Ask Pulse']
const planTabForPath = (segment?: string): PlanTab => segment === 'ai' ? 'Ask Pulse' : planTabs.find((tab) => tab.toLowerCase() === segment?.replaceAll('-', ' ')) ?? 'Overview'
const readLegacyCollections = () => readStorage<LegacyCollections>('pulse.collections', { Goals: [], Projects: [], Routines: [] })
const readProjects = () => readStorage<Project[]>('pulse.projects', readLegacyCollections().Projects).map((project) => ({
  ...project,
  startDate: project.startDate ?? project.createdAt,
  endDate: project.endDate ?? project.deadline,
}))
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
const projectStart = (project: Project) => project.startDate ?? project.createdAt
const projectEnd = (project: Project) => project.endDate ?? project.deadline
const weekdays = [
  { day: 1, short: 'Mon', name: 'Monday' }, { day: 2, short: 'Tue', name: 'Tuesday' },
  { day: 3, short: 'Wed', name: 'Wednesday' }, { day: 4, short: 'Thu', name: 'Thursday' },
  { day: 5, short: 'Fri', name: 'Friday' }, { day: 6, short: 'Sat', name: 'Saturday' },
  { day: 0, short: 'Sun', name: 'Sunday' },
]
const taskOccursOn = (task: Task, date: string, projects: Project[], goals: Goal[]) => {
  if (!task.isRoutine) return task.date === date
  const goal = goals.find((item) => item.id === task.goalId)
  const projectId = goal?.projectId || task.projectId
  const project = projects.find((item) => item.id === projectId)
  const startDate = [task.date, goal?.startDate, project && projectStart(project)].filter((value): value is string => Boolean(value)).sort().at(-1) ?? task.date
  const endDate = [task.endDate, goal?.endDate, project && projectEnd(project)].filter((value): value is string => Boolean(value)).sort()[0]
  if (date < startDate || (endDate && date > endDate)) return false
  const start = parseDate(task.date)
  const occurrence = parseDate(date)
  if ((task.recurrence ?? 'daily') === 'daily') return true
  if (task.recurrence === 'weekly') return start.getDay() === occurrence.getDay()
  if (task.recurrence === 'weekdays') return task.repeatDays?.includes(occurrence.getDay()) ?? false
  const lastDay = new Date(occurrence.getFullYear(), occurrence.getMonth() + 1, 0).getDate()
  return occurrence.getDate() === Math.min(start.getDate(), lastDay)
}
const tasksForDate = (tasks: Task[], projects: Project[], goals: Goal[], date: string): TaskOccurrence[] => tasks
  .filter((task) => taskOccursOn(task, date, projects, goals))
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
  const [selectedProjectId, setSelectedProjectId] = useState(() => {
    const [path, section, projectId] = window.location.pathname.split('/').filter(Boolean)
    return path === 'plan' && section === 'projects' ? decodeURIComponent(projectId ?? '') : ''
  })
  const [tasks, setTasks] = useState<Task[]>(readTasks)
  const [projects, setProjects] = useState<Project[]>(readProjects)
  const [goals, setGoals] = useState<Goal[]>(() => readStorage<Goal[]>('pulse.goals', readLegacyCollections().Goals.map((goal) => ({ ...goal, projectId: '' }))))
  const [reflections, setReflections] = useState<Record<string, string>>(() => readStorage('pulse.reflections', {}))
  const [profile, setProfile] = useState<Profile>(() => readStorage('pulse.profile', { name: '', email: '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }))
  const [dailyQuote, setDailyQuote] = useState(getDailyQuote)
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmation | null>(null)
  const [newTaskIsRoutine, setNewTaskIsRoutine] = useState(false)
  const [taskCreationProjectId, setTaskCreationProjectId] = useState('')
  const [taskCreationGoalId, setTaskCreationGoalId] = useState('')
  const [creationKind, setCreationKind] = useState<CollectionKind | null>(null)
  const [goalCreationProjectId, setGoalCreationProjectId] = useState('')
  const [createdProjectId, setCreatedProjectId] = useState('')
  const [createdGoalId, setCreatedGoalId] = useState('')
  const [showAsk, setShowAsk] = useState(() => ['/plan/ask-pulse', '/plan/ai'].includes(window.location.pathname))
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [appInstalled, setAppInstalled] = useState(() => isNativeApp || window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [taskSearch, setTaskSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayKey())
  const profileInitial = profile.name.trim().charAt(0).toUpperCase() || 'P'

  useEffect(() => { localStorage.setItem('pulse.tasks', JSON.stringify(tasks)) }, [tasks])
  useEffect(() => { localStorage.setItem('pulse.projects', JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem('pulse.goals', JSON.stringify(goals)) }, [goals])
  useEffect(() => { localStorage.setItem('pulse.reflections', JSON.stringify(reflections)) }, [reflections])
  useEffect(() => { localStorage.setItem('pulse.profile', JSON.stringify(profile)) }, [profile])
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
      const [path, nested, projectId] = window.location.pathname.split('/').filter(Boolean)
      setPage(path === 'plan' || path === 'calendar' || path === 'insights' || path === 'settings' ? path : 'today')
      if (path === 'plan') {
        setPlanTab(planTabForPath(nested))
        setSelectedProjectId(nested === 'projects' ? decodeURIComponent(projectId ?? '') : '')
      } else {
        setSelectedProjectId('')
      }
    }
    window.addEventListener('popstate', handlePop)
    return () => window.removeEventListener('popstate', handlePop)
  }, [])

  const navigate = (next: Page, tab: PlanTab = 'Overview') => {
    setPage(next)
    setMobileOpen(false)
    setSelectedProjectId('')
    if (next === 'plan') setPlanTab(tab)
    const path = next === 'plan' && tab !== 'Overview' ? `/plan/${tab.toLowerCase().replace(' ', '-')}` : `/${next}`
    window.history.pushState({}, '', path)
  }
  const changePlanTab = (tab: PlanTab) => {
    setPlanTab(tab)
    setSelectedProjectId('')
    const path = tab === 'Overview' ? '/plan' : `/plan/${tab.toLowerCase().replace(' ', '-')}`
    window.history.pushState({}, '', path)
  }
  const openProject = (projectId: string) => {
    setPage('plan')
    setPlanTab('Projects')
    setSelectedProjectId(projectId)
    setMobileOpen(false)
    window.history.pushState({}, '', `/plan/projects/${encodeURIComponent(projectId)}`)
  }
  const backToProjects = () => {
    setSelectedProjectId('')
    setPlanTab('Projects')
    window.history.pushState({}, '', '/plan/projects')
  }
  const openTaskModal = (isRoutine = false, projectId = '', goalId = '') => {
    setNewTaskIsRoutine(isRoutine)
    setCreatedProjectId('')
    setCreatedGoalId('')
    setTaskCreationProjectId(projectId)
    setTaskCreationGoalId(goalId)
    setShowTaskModal(true)
  }
  const openGoalModal = (projectId = '') => {
    setGoalCreationProjectId(projectId)
    setCreationKind('Goals')
  }
  const addTask = (title: string, date: string, priority: Task['priority'], scheduledAt: string, projectId: string, goalId: string, isRoutine: boolean, recurrence: Recurrence, endDate: string, repeatDays: number[]) => {
    setTasks((current) => [...current, {
      id: crypto.randomUUID(), title, date, priority, scheduledAt,
      completed: false, createdAt: todayKey(), completedAt: '', projectId, goalId, isRoutine,
      recurrence: isRoutine ? recurrence : undefined,
      endDate: isRoutine && endDate ? endDate : undefined,
      repeatDays: isRoutine && recurrence === 'weekdays' ? repeatDays : undefined,
      completedDates: isRoutine ? [] : undefined,
    }])
    setShowTaskModal(false)
  }
  const toggleTask = (id: string, occurrenceDate = todayKey()) => setTasks((current) => current.map((task) => {
    if (task.id !== id) return task
    if (occurrenceDate > todayKey() || (task.isRoutine && !taskOccursOn(task, occurrenceDate, projects, goals))) return task
    if (task.isRoutine) {
      const completedDates = task.completedDates ?? []
      const isDone = completedDates.includes(occurrenceDate)
      return { ...task, completedDates: isDone ? completedDates.filter((date) => date !== occurrenceDate) : [...completedDates, occurrenceDate] }
    }
    return { ...task, completed: !task.completed, completedAt: task.completed ? '' : occurrenceDate }
  }))
  const deleteTask = (id: string) => {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    setDeleteConfirmation({
      title: 'Are you sure you want to delete this task?',
      message: `"${task.title}" will be permanently deleted.`,
      onConfirm: () => setTasks((current) => current.filter((item) => item.id !== id)),
    })
  }
  const deleteGoal = (id: string) => {
    const goal = goals.find((item) => item.id === id)
    if (!goal) return
    const linkedTasks = tasks.filter((task) => task.goalId === id).length
    setDeleteConfirmation({
      title: 'Are you sure you want to delete this goal?',
      message: `"${goal.name}" will be deleted. Its ${linkedTasks} linked task${linkedTasks === 1 ? '' : 's'} will be kept and unlinked.`,
      onConfirm: () => {
        setGoals((current) => current.filter((item) => item.id !== id))
        setTasks((current) => current.map((task) => task.goalId === id
          ? { ...task, goalId: undefined, projectId: task.projectId || goal.projectId }
          : task))
      },
    })
  }
  const deleteProject = (id: string) => {
    const project = projects.find((item) => item.id === id)
    if (!project) return
    const linkedGoals = goals.filter((goal) => goal.projectId === id).length
    const linkedTasks = tasks.filter((task) => task.projectId === id).length
    setDeleteConfirmation({
      title: 'Are you sure you want to delete this project?',
      message: `"${project.name}" will be deleted. Its ${linkedGoals} goal${linkedGoals === 1 ? '' : 's'} and ${linkedTasks} task${linkedTasks === 1 ? '' : 's'} will be kept and unlinked.`,
      onConfirm: () => {
        setProjects((current) => current.filter((item) => item.id !== id))
        setGoals((current) => current.map((goal) => goal.projectId === id ? { ...goal, projectId: '' } : goal))
        setTasks((current) => current.map((task) => task.projectId === id ? { ...task, projectId: '' } : task))
        if (selectedProjectId === id) backToProjects()
      },
    })
  }
  const addPlanItem = (kind: CollectionKind, name: string, projectId = '', startDate = '', endDate = '') => {
    const item = { id: crypto.randomUUID(), name, createdAt: todayKey() }
    if (kind === 'Projects') {
      setProjects((current) => [...current, { ...item, startDate, endDate, deadline: endDate }])
      setCreatedProjectId(item.id)
    } else {
      setGoals((current) => [...current, { ...item, projectId, startDate, endDate }])
      setCreatedGoalId(item.id)
    }
    setCreationKind(null)
  }
  const applySuggestedPlan = (plan: SuggestedPlan) => {
    const projectId = crypto.randomUUID()
    const createdAt = todayKey()
    const nextGoals: Goal[] = []
    const nextTasks: Task[] = []
    for (const goal of plan.goals) {
      const goalId = crypto.randomUUID()
      nextGoals.push({ id: goalId, name: goal.name, projectId, createdAt })
      for (const task of goal.tasks) {
        nextTasks.push({
          id: crypto.randomUUID(), title: task.title, date: task.date, priority: 'medium',
          scheduledAt: new Date(`2000-01-01T${task.time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          completed: false, createdAt, completedAt: '', projectId, goalId,
        })
      }
    }
    setProjects((current) => [...current, { id: projectId, name: plan.projectName, createdAt }])
    setGoals((current) => [...current, ...nextGoals])
    setTasks((current) => [...current, ...nextTasks])
  }
  const promptToInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    setInstallPrompt(null)
    if (choice.outcome === 'accepted') setAppInstalled(true)
  }
  const todayTasks = tasksForDate(tasks, projects, goals, todayKey())
  const completeToday = todayTasks.filter((task) => task.completed).length
  const selectedProject = projects.find((project) => project.id === selectedProjectId)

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
            <span className="avatar">{profileInitial}</span><span className="profile-copy"><strong>{profile.name || 'Your profile'}</strong><small>{profile.email || 'Personal space'}</small></span><MoreHorizontal size={18} />
          </button>
        </div>
      </aside>
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><span className="brand-mark"><span /></span></button>
          <div className="breadcrumb"><span>Personal space</span><ChevronRight size={14} /><strong>{page === 'plan' ? `Plan / ${selectedProject?.name ?? planTab}` : navItems.find((item) => item.id === page)?.label ?? 'Settings'}</strong></div>
          <div className="top-actions">
            <button className="ask-top-button" aria-label="Ask Pulse" onClick={() => setShowAsk(true)}><Sparkles size={15} /> <span>Ask Pulse</span><kbd>⌘ K</kbd></button>
            <button className="icon-button settings-button" aria-label="Settings" onClick={() => navigate('settings')}><Settings size={18} /></button>
            <button className="avatar top-avatar" aria-label={`Open profile settings for ${profile.name || 'your profile'}`} onClick={() => navigate('settings')}>{profileInitial}</button>
          </div>
        </header>

        <main className="page-content">
          {page === 'today' && <TodayPage tasks={todayTasks} completeToday={completeToday} toggleTask={toggleTask} onDeleteTask={deleteTask} dailyQuote={dailyQuote} onAddTask={() => openTaskModal()} onAsk={() => setShowAsk(true)} onViewTasks={() => navigate('plan', 'Tasks')} onSaveReflection={(text) => setReflections((current) => ({ ...current, [todayKey()]: text }))} />}
          {page === 'plan' && <PlanPage tab={planTab} setTab={changePlanTab} selectedProject={selectedProject} onOpenProject={openProject} onBackToProjects={backToProjects} tasks={tasks} projects={projects} goals={goals} onAddTask={openTaskModal} onAddGoal={openGoalModal} onDeleteTask={deleteTask} onDeleteGoal={deleteGoal} onDeleteProject={deleteProject} onAddCollection={(kind) => kind === 'Goals' ? openGoalModal() : setCreationKind('Projects')} onToggleTask={toggleTask} search={taskSearch} setSearch={setTaskSearch} onAsk={() => setShowAsk(true)} />}
          {page === 'calendar' && <CalendarPage tasks={tasks} projects={projects} goals={goals} reflections={reflections} selectedDate={selectedDate} setSelectedDate={setSelectedDate} onSaveReflection={(date, text) => setReflections((current) => ({ ...current, [date]: text }))} onToggleTask={toggleTask} onDeleteTask={deleteTask} onAddTask={() => openTaskModal()} />}
          {page === 'insights' && <InsightsPage tasks={tasks} reflections={reflections} />}
          {page === 'settings' && <SettingsPage canInstall={Boolean(installPrompt)} isInstalled={appInstalled} onInstall={promptToInstall} profile={profile} onSaveProfile={setProfile} />}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileNavItems.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => navigate(id)} aria-current={page === id ? 'page' : undefined}><Icon size={20} strokeWidth={1.8} /><span>{label}</span></button>)}
      </nav>

      <DeepWorkTimer tasks={tasks} />
      {showTaskModal && <TaskModal projects={projects} goals={goals} initialRoutine={newTaskIsRoutine} initialProjectId={taskCreationProjectId} initialGoalId={taskCreationGoalId} createdProjectId={createdProjectId} createdGoalId={createdGoalId} onCreateProject={() => setCreationKind('Projects')} onCreateGoal={openGoalModal} onClose={() => setShowTaskModal(false)} onAdd={addTask} />}
      {creationKind === 'Projects' && <ProjectModal onClose={() => setCreationKind(null)} onSave={(name, deadline) => addPlanItem('Projects', name, '', '', deadline)} />}
      {creationKind === 'Goals' && <GoalModal projects={projects} initialProjectId={goalCreationProjectId} onClose={() => setCreationKind(null)} onSave={(name, projectId) => addPlanItem('Goals', name, projectId)} />}
      {deleteConfirmation && <Modal onClose={() => setDeleteConfirmation(null)}><section className="delete-confirm-content"><div className="modal-eyebrow">TAKE A MOMENT</div><h2>{deleteConfirmation.title}</h2><p>{deleteConfirmation.message}</p><div className="delete-confirm-actions"><button type="button" autoFocus className="button button-primary" onClick={() => setDeleteConfirmation(null)}>No, keep it</button><button type="button" className="button button-secondary delete-confirm-button" onClick={() => { deleteConfirmation.onConfirm(); setDeleteConfirmation(null) }}>Yes, delete</button></div></section></Modal>}
      {showAsk && (isNativeApp
        ? <Modal onClose={() => setShowAsk(false)}><section className="delete-confirm-content"><h2>Ask Pulse</h2><p>{nativeAiMessage}</p><div className="delete-confirm-actions"><button type="button" className="button button-primary" autoFocus onClick={() => setShowAsk(false)}>Close</button></div></section></Modal>
        : <AskModal onClose={() => setShowAsk(false)} profileInitial={profileInitial} projects={projects} goals={goals} tasks={tasks} onApplyPlan={applySuggestedPlan} />)}
    </div>
  )
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}</div>
}

function TodayPage({ tasks, completeToday, toggleTask, onDeleteTask, dailyQuote, onAddTask, onAsk, onViewTasks, onSaveReflection }: { tasks: TaskOccurrence[]; completeToday: number; toggleTask: (id: string, occurrenceDate?: string) => void; onDeleteTask: (id: string) => void; dailyQuote: string; onAddTask: () => void; onAsk: () => void; onViewTasks: () => void; onSaveReflection: (text: string) => void }) {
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
        <button className="button button-primary mobile-home-add" onClick={onAddTask}><Plus size={16} /> Add a task</button>
      </div>
      <button className="button button-secondary quick-add-top" onClick={onAddTask}><Plus size={16} /> Add a task</button>
    </div>

    <section className="focus-section">
      <div className="section-heading"><div><div className="section-kicker"><span className="kicker-line" /> YOUR FOCUS</div><h2>Today, at a glance</h2></div><span className="task-count">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span></div>
      {tasks.length === 0 ? <div className="empty-focus">
        <div className="empty-illustration"><span className="empty-sun" /><span className="empty-hill hill-one" /><span className="empty-hill hill-two" /><Leaf className="empty-leaf" size={22} strokeWidth={1.4} /></div>
        <div className="empty-copy"><h3>A little room to breathe.</h3><p>What's one thing you want to get done today?</p><button className="button button-primary" onClick={onAddTask}><Plus size={16} /> Add a task</button></div>
      </div> : <div className="focus-list">
        {visibleTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => toggleTask(task.id, task.occurrenceDate)} onDelete={() => onDeleteTask(task.id)} />)}
        {remaining > 0 && <button className="view-all-link" onClick={onViewTasks}>View all {tasks.length} tasks <ArrowRight size={15} /></button>}
        <button className="add-task-inline" onClick={onAddTask}><Plus size={16} /> Add a task</button>
      </div>}
    </section>

    <div className="today-lower-grid">
      <section className="ask-panel">
        <div className="ask-panel-head"><span className="ask-orbit"><Sparkles size={17} /></span><span>THINKING PARTNER</span></div>
        <h2>Ask Pulse<span className="period">.</span></h2>
        <p>Bring an idea, a knot to untangle, or a plan that needs a first step.</p>
        <button className="ask-prompt" onClick={onAsk}><span>What would you like to work towards?</span><span className="send-circle"><ArrowUp size={17} /></span></button>
        <div className="connection-note"><span /> Open Ask Pulse to check its connection</div>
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

function TaskRow({ task, index, context, toggleDisabled = false, onToggle, onDelete }: { task: Task; index: number; context?: string; toggleDisabled?: boolean; onToggle: () => void; onDelete?: () => void }) {
  return <div className={`task-row ${task.completed ? 'task-completed' : ''}`}>
    <button className="task-check" disabled={toggleDisabled} onClick={onToggle} aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}>{task.completed ? <CheckCircle2 size={21} /> : <Circle size={21} />}</button>
    <span className="task-index">0{index + 1}</span>
    <div className="task-main"><strong>{task.title}</strong><div className="task-meta"><span className={`priority-dot priority-${task.priority}`} />{task.priority} priority{task.isRoutine && <span className="routine-label">ROUTINE</span>}{context && <><span className="meta-divider">·</span><span className="task-context">{context}</span></>}{task.scheduledAt && <><span className="meta-divider">·</span><Clock3 size={12} />{task.scheduledAt}</>}</div></div>
    {task.completed ? <span className="done-label">DONE</span> : <span className="task-date-label">{task.date === todayKey() ? 'TODAY' : formatDate(parseDate(task.date), { month: 'short', day: 'numeric' }).toUpperCase()}</span>}
    {onDelete && <button className="icon-button task-delete-button" aria-label={`Delete task ${task.title}`} title="Delete task" onClick={onDelete}><Trash2 size={15} /></button>}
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

function PlanPage({ tab, setTab, selectedProject, onOpenProject, onBackToProjects, tasks, projects, goals, onAddTask, onAddGoal, onDeleteTask, onDeleteGoal, onDeleteProject, onAddCollection, onToggleTask, search, setSearch, onAsk }: { tab: PlanTab; setTab: (tab: PlanTab) => void; selectedProject?: Project; onOpenProject: (projectId: string) => void; onBackToProjects: () => void; tasks: Task[]; projects: Project[]; goals: Goal[]; onAddTask: (isRoutine?: boolean, projectId?: string, goalId?: string) => void; onAddGoal: (projectId?: string) => void; onDeleteTask: (id: string) => void; onDeleteGoal: (id: string) => void; onDeleteProject: (id: string) => void; onAddCollection: (kind: CollectionKind) => void; onToggleTask: (id: string, occurrenceDate?: string) => void; search: string; setSearch: (value: string) => void; onAsk: () => void }) {
  const tabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Tasks', 'Routines']
  const filteredTasks = tasks.filter((task) => task.title.toLowerCase().includes(search.toLowerCase()))
  const routineTasks = tasks.filter((task) => task.isRoutine)
  const taskForToday = (task: Task): Task | TaskOccurrence => task.isRoutine ? tasksForDate([task], projects, goals, todayKey())[0] ?? { ...task, completed: false, completedAt: '' } : task
  const collectionKind: CollectionKind | null = tab === 'Goals' || tab === 'Projects' ? tab : null
  const action = tab === 'Tasks' ? <button className="button button-primary" onClick={() => onAddTask()}><Plus size={16} /> New task</button> : tab === 'Routines' ? <button className="button button-primary" onClick={() => onAddTask(true)}><Plus size={16} /> New routine</button> : collectionKind ? <button className="button button-primary" onClick={() => onAddCollection(collectionKind)}><Plus size={16} /> Create {collectionKind === 'Goals' ? 'a goal' : 'a project'}</button> : undefined
  const taskContext = (task: Task) => {
    const goal = goals.find((item) => item.id === task.goalId)
    const project = projects.find((item) => item.id === (goal?.projectId || task.projectId))
    return [project?.name, goal?.name].filter(Boolean).join(' / ')
  }
  const projectTasks = (projectId: string) => tasks.filter((task) => task.projectId === projectId || goals.some((goal) => goal.id === task.goalId && goal.projectId === projectId))
  const projectTaskCount = (projectId: string) => projectTasks(projectId).length
  if (selectedProject) return <ProjectDetailPage
    project={selectedProject}
    goals={goals.filter((goal) => goal.projectId === selectedProject.id)}
    tasks={projectTasks(selectedProject.id)}
    projects={projects}
    allGoals={goals}
    onBack={onBackToProjects}
    onAddTask={(isRoutine, goalId) => onAddTask(isRoutine, selectedProject.id, goalId)}
    onAddGoal={() => onAddGoal(selectedProject.id)}
    onDeleteProject={() => onDeleteProject(selectedProject.id)}
    onDeleteGoal={onDeleteGoal}
    onDeleteTask={onDeleteTask}
    onToggleTask={onToggleTask}
  />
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
            {projects.slice(0, 3).map((project) => <button className="hierarchy-project project-link" key={project.id} onClick={() => onOpenProject(project.id)} aria-label={`Open project ${project.name}`}><span className="outline-symbol warm"><FolderKanban size={17} /></span><span className="hierarchy-project-copy"><strong>{project.name}</strong><small>{goals.filter((goal) => goal.projectId === project.id).length} goals · {projectTaskCount(project.id)} tasks</small>{goals.filter((goal) => goal.projectId === project.id).length > 0 && <small className="hierarchy-children">{goals.filter((goal) => goal.projectId === project.id).map((goal) => goal.name).join(' · ')}</small>}</span><ArrowRight size={16} /></button>)}
            {goals.filter((goal) => !goal.projectId || !projects.some((project) => project.id === goal.projectId)).slice(0, 3).map((goal) => <div className="plan-empty-row" key={goal.id}><span className="outline-symbol"><Target size={17} /></span><div><strong>{goal.name}</strong><small>Independent goal · {tasks.filter((task) => task.goalId === goal.id).length} tasks</small></div></div>)}
          </>}
        </section>
      </div>
      <section className="recent-tasks"><div className="overview-title"><div><span className="section-kicker">KEEP IT MOVING</span><h2>Tasks</h2></div><button className="text-action" onClick={() => setTab('Tasks')}>View all <ArrowRight size={14} /></button></div>{tasks.length === 0 ? <div className="tasks-overview-empty"><ListTodo size={18} /><span>Nothing on your list yet.</span><button onClick={() => onAddTask()}>Add a task <Plus size={14} /></button></div> : tasks.slice(0, 3).map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={Boolean(task.isRoutine && !taskOccursOn(task, todayKey(), projects, goals))} onToggle={() => onToggleTask(task.id, todayKey())} onDelete={() => onDeleteTask(task.id)} />)}</section>
    </div>}
    {tab === 'Tasks' && <section className="tasks-full"><div className="task-toolbar"><label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" /></label><span className="task-total">{filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}</span></div>{filteredTasks.length === 0 ? <EmptyCollection icon={<ListTodo size={22} />} title={search ? 'No matching tasks.' : 'Nothing on your list yet.'} text={search ? 'Try a different search.' : 'Give your next step somewhere to land.'} action={!search && <button className="button button-secondary" onClick={() => onAddTask()}><Plus size={15} /> Add a task</button>} /> : <div className="task-table">{filteredTasks.map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={Boolean(task.isRoutine && !taskOccursOn(task, todayKey(), projects, goals))} onToggle={() => onToggleTask(task.id, todayKey())} onDelete={() => onDeleteTask(task.id)} />)}</div>}</section>}
    {tab === 'Goals' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">YOUR OWN PACE</span><h2>Goals worth growing.</h2><p>Choose a direction and, if it helps, connect it to a larger project.</p></div></div>{goals.length === 0 ? <EmptyCollection icon={<Target size={22} />} title="No goals yet." text="Goals can belong to a project or stand on their own." action={<button className="button button-primary" onClick={() => onAddCollection('Goals')}><Plus size={15} /> Create a goal</button>} /> : <div className="collection-items">{goals.map((goal) => <div className="collection-item" key={goal.id}><span className="collection-item-icon"><Target size={17} /></span><span className="collection-item-copy"><strong>{goal.name}</strong><small>{projects.find((project) => project.id === goal.projectId)?.name ?? 'Independent goal'} · {tasks.filter((task) => task.goalId === goal.id).length} tasks</small></span><span className="collection-item-kind">GOAL</span><button className="icon-button item-delete-button" aria-label={`Delete goal ${goal.name}`} title="Delete goal" onClick={() => onDeleteGoal(goal.id)}><Trash2 size={15} /></button></div>)}</div>}</section>}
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
        <div className="project-group-heading"><button className="project-open-button" aria-label={`Open project ${project.name}`} onClick={() => onOpenProject(project.id)}><span className="collection-item-icon warm-project"><FolderKanban size={17} /></span><span><strong>{project.name}</strong><small>{projectGoals.length} goals · {taskItems.length} tasks</small></span><ArrowRight size={16} /></button><button className="icon-button item-delete-button" aria-label={`Delete project ${project.name}`} title="Delete project" onClick={() => onDeleteProject(project.id)}><Trash2 size={15} /></button></div>
        <div className="project-progress">
          <div className="project-progress-heading"><span>Task progress</span><strong>{completedCount} / {taskItems.length} complete</strong></div>
          <div className="project-progress-track"><span style={{ width: `${taskProgress}%` }} /></div>
          <div className="project-time-heading"><span>Time</span><strong>{daysLeft === null ? 'No deadline set' : daysLeft < 0 ? `${Math.abs(daysLeft)} days overdue` : `${daysLeft} days remaining`}</strong>{deadlineDate && <small>Due {formatDate(deadlineDate, { month: 'short', day: 'numeric', year: 'numeric' })}</small>}</div>
          {deadlineDate && <div className="project-progress-track time-track"><span style={{ width: `${timeProgress}%` }} /></div>}
        </div>
        {projectGoals.length === 0 ? <p className="project-no-goals">No goals in this project yet.</p> : projectGoals.map((goal) => <div className="nested-goal-row" key={goal.id}><span className="nested-goal-mark"><Target size={14} /></span><div><strong>{goal.name}</strong><small>{tasks.filter((task) => task.goalId === goal.id).length} tasks</small></div></div>)}
      </section>
    })}</div>}</section>}
    {tab === 'Routines' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">REPEATABLE TASKS</span><h2>Routines</h2><p>Routines appear on their scheduled dates and can still belong to a project or goal.</p></div></div>{routineTasks.length === 0 ? <EmptyCollection icon={<Clock3 size={22} />} title="No routines yet." text="Create a task and mark it as a routine. It can still be assigned to a project and goal." action={<button className="button button-primary" onClick={() => onAddTask(true)}><Plus size={15} /> Create a routine</button>} /> : <div className="task-table">{routineTasks.map((task, index) => <TaskRow key={task.id} task={taskForToday(task)} index={index} context={taskContext(task)} toggleDisabled={!taskOccursOn(task, todayKey(), projects, goals)} onToggle={() => onToggleTask(task.id, todayKey())} onDelete={() => onDeleteTask(task.id)} />)}</div>}</section>}
  </div>
}

function EmptyCollection({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="collection-empty"><span className="collection-empty-icon">{icon}</span><h3>{title}</h3><p>{text}</p>{action}</div>
}

function ProjectDetailPage({ project, goals, tasks, projects, allGoals, onBack, onAddTask, onAddGoal, onDeleteProject, onDeleteGoal, onDeleteTask, onToggleTask }: { project: Project; goals: Goal[]; tasks: Task[]; projects: Project[]; allGoals: Goal[]; onBack: () => void; onAddTask: (isRoutine: boolean, goalId?: string) => void; onAddGoal: () => void; onDeleteProject: () => void; onDeleteGoal: (id: string) => void; onDeleteTask: (id: string) => void; onToggleTask: (id: string, occurrenceDate?: string) => void }) {
  const taskCount = tasks.length
  const routineCount = tasks.filter((task) => task.isRoutine).length
  const completedCount = tasks.filter((task) => task.isRoutine
    ? task.completedDates?.includes(todayKey())
    : task.completed).length
  const projectStartDate = projectStart(project)
  const projectEndDate = projectEnd(project)
  const durationInDays = (start: string, end: string) => Math.max(1, Math.ceil((parseDate(end).getTime() - parseDate(start).getTime()) / 86400000) + 1)
  const displayDate = (date: string) => formatDate(parseDate(date), { month: 'short', day: 'numeric', year: 'numeric' })
  const taskForToday = (task: Task): TaskOccurrence | Task => task.isRoutine
    ? tasksForDate([task], projects, allGoals, todayKey())[0] ?? { ...task, completed: false, completedAt: '' }
    : task
  const addGoalTask = (goalId: string) => onAddTask(false, goalId)
  return <div className="standard-page project-detail-page">
    <div className="project-detail-back"><button className="button button-secondary" onClick={onBack}><ChevronLeft size={15} /> All projects</button></div>
    <div className="project-detail-heading">
      <div><div className="eyebrow">PROJECT OVERVIEW</div><h1>{project.name}</h1><p>Goals, tasks, and routines connected to this project.</p></div>
      <button className="button button-secondary project-delete-action" onClick={onDeleteProject}><Trash2 size={15} /> Delete project</button>
    </div>
    <section className="project-detail-summary" aria-label="Project summary">
      <div><span>STARTED</span><strong>{displayDate(projectStartDate)}</strong></div>
      <div><span>END DATE</span><strong>{projectEndDate ? displayDate(projectEndDate) : 'Not set'}</strong></div>
      <div><span>DURATION</span><strong>{projectEndDate ? `${durationInDays(projectStartDate, projectEndDate)} days` : 'Ongoing'}</strong></div>
      <div><span>GOALS</span><strong>{goals.length}</strong></div>
      <div><span>TASKS</span><strong>{taskCount - routineCount}</strong></div>
      <div><span>ROUTINES</span><strong>{routineCount}</strong></div>
    </section>
    <div className="project-detail-progress"><div><span>Completed today</span><strong>{completedCount} / {taskCount}</strong></div><span className="project-detail-progress-track"><span style={{ width: `${taskCount ? Math.round(completedCount / taskCount * 100) : 0}%` }} /></span></div>
    <section className="project-detail-section">
      <div className="project-detail-section-heading"><div><span className="section-kicker">CONNECTED DIRECTION</span><h2>Goals</h2></div><button className="button button-secondary" onClick={onAddGoal}><Plus size={14} /> Add goal</button></div>
      {goals.length ? <div className="project-detail-goals">{goals.map((goal) => {
        const goalTasks = tasks.filter((task) => task.goalId === goal.id)
        const goalStartDate = goal.startDate
        const goalEndDate = goal.endDate
        return <article className="project-detail-goal" key={goal.id}>
          <div className="project-detail-goal-heading"><span className="collection-item-icon"><Target size={16} /></span><div><strong>{goal.name}</strong><small>{goalTasks.length} linked {goalTasks.length === 1 ? 'item' : 'items'}{goal.createdAt ? ` · Added ${displayDate(goal.createdAt)}` : ''}</small></div><button className="icon-button item-delete-button" aria-label={`Delete goal ${goal.name}`} onClick={() => onDeleteGoal(goal.id)}><Trash2 size={15} /></button></div>
          {(goalStartDate || goalEndDate) && <div className="project-detail-date-line"><CalendarDays size={14} /><span>{goalStartDate ? displayDate(goalStartDate) : 'Start date not set'} – {goalEndDate ? displayDate(goalEndDate) : 'End date not set'}</span>{goalStartDate && goalEndDate && <strong>{durationInDays(goalStartDate, goalEndDate)} days</strong>}</div>}
          <button className="text-action project-add-goal-task" onClick={() => addGoalTask(goal.id)}><Plus size={14} /> Add task to this goal</button>
        </article>
      })}</div> : <EmptyCollection icon={<Target size={22} />} title="No goals connected yet." text="Add a task to this project, or create a goal from the Goals section." />}
    </section>
    <section className="project-detail-section">
      <div className="project-detail-section-heading"><div><span className="section-kicker">WORK IN PROGRESS</span><h2>Tasks & routines</h2></div><div className="project-detail-actions"><button className="button button-secondary" onClick={() => onAddTask(false)}><Plus size={14} /> Add task</button><button className="button button-secondary" onClick={() => onAddTask(true)}><Plus size={14} /> Add routine</button></div></div>
      {tasks.length ? <div className="project-detail-task-list">{tasks.map((task) => <ProjectTaskCard key={task.id} task={{ ...taskForToday(task), date: task.date }} goalName={goals.find((goal) => goal.id === task.goalId)?.name} canToggle={!task.isRoutine || taskOccursOn(task, todayKey(), projects, allGoals)} onToggle={() => onToggleTask(task.id, todayKey())} onDelete={() => onDeleteTask(task.id)} displayDate={displayDate} />)}</div> : <EmptyCollection icon={<ListTodo size={22} />} title="No tasks in this project yet." text="Add a task or routine to get started." />}
    </section>
  </div>
}

function ProjectTaskCard({ task, goalName, canToggle, onToggle, onDelete, displayDate }: { task: Task; goalName?: string; canToggle: boolean; onToggle: () => void; onDelete: () => void; displayDate: (date: string) => string }) {
  const completionLabel = task.isRoutine
    ? `${task.completed ? 'Done today' : 'Not done today'} · ${task.completedDates?.length ?? 0} completions`
    : task.completed ? 'Completed' : 'Open'
  const routineDuration = task.isRoutine && task.endDate
    ? Math.max(1, Math.ceil((parseDate(task.endDate).getTime() - parseDate(task.date).getTime()) / 86400000) + 1)
    : null
  return <article className={`project-detail-task ${task.completed ? 'task-completed' : ''}`}>
    <button className="task-check" disabled={!canToggle} aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`} onClick={onToggle}>{task.completed ? <CheckCircle2 size={20} /> : <Circle size={20} />}</button>
    <div className="project-detail-task-copy"><strong>{task.title}</strong><div className="project-detail-task-meta"><span className={`priority-dot priority-${task.priority}`} />{task.priority} priority{goalName && <><span className="meta-divider">·</span>{goalName}</>}</div><div className="project-detail-task-dates">{task.createdAt && <span>Added {displayDate(task.createdAt)}</span>}{task.isRoutine ? <><span>Starts {displayDate(task.date)}</span>{task.endDate && <span>Ends {displayDate(task.endDate)}</span>}{routineDuration && <span>{routineDuration} days</span>}<span>Repeats {task.recurrence === 'weekdays' ? weekdays.filter(({ day }) => task.repeatDays?.includes(day)).map(({ short }) => short).join(', ') : (task.recurrence ?? 'daily')}</span>{task.scheduledAt && <span>{task.scheduledAt}</span>}</> : <><span>Due {displayDate(task.date)}</span>{task.scheduledAt && <span>{task.scheduledAt}</span>}</>}<span>{completionLabel}</span></div></div>
    <button className="icon-button task-delete-button" aria-label={`Delete task ${task.title}`} onClick={onDelete}><Trash2 size={15} /></button>
  </article>
}

function CalendarPage({ tasks: taskTemplates, projects, goals, reflections, selectedDate, setSelectedDate, onSaveReflection, onToggleTask, onDeleteTask, onAddTask }: { tasks: Task[]; projects: Project[]; goals: Goal[]; reflections: Record<string, string>; selectedDate: string; setSelectedDate: (date: string) => void; onSaveReflection: (date: string, text: string) => void; onToggleTask: (id: string, occurrenceDate?: string) => void; onDeleteTask: (id: string) => void; onAddTask: () => void }) {
  const [monthOffset, setMonthOffset] = useState(0)
  const [view, setView] = useState<'Month' | 'Week' | 'Day'>('Month')
  const base = new Date()
  const monthDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  const selectedDateObj = parseDate(selectedDate)
  const headingDate = view === 'Month' ? monthDate : selectedDateObj
  const monthLabel = `${formatDate(headingDate, { month: 'short' })}'${String(headingDate.getFullYear()).slice(-2).padStart(2, '0')}`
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
  const tasks: TaskOccurrence[] = [...taskTemplates.filter((task) => !task.isRoutine).map((task) => ({ ...task, occurrenceDate: task.date })), ...taskTemplates.filter((task) => task.isRoutine).flatMap((task) => visibleDates.flatMap((date) => tasksForDate([task], projects, goals, date)))]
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
    <SelectedDayHistory key={selectedDate} date={selectedDate} scheduledTasks={selectedTasks} completedTasks={completedOnDate} reflection={reflections[selectedDate] ?? ''} onToggleTask={onToggleTask} onDeleteTask={onDeleteTask} onSave={(text) => onSaveReflection(selectedDate, text)} />
    <div className="calendar-footnote"><span className="footnote-icon"><Clock3 size={15} /></span><p>Due dates and scheduled time are different. Nothing gets a calendar slot unless you choose one.</p></div>
  </div>
}

function SelectedDayHistory({ date, scheduledTasks, completedTasks, reflection, onToggleTask, onDeleteTask, onSave }: { date: string; scheduledTasks: TaskOccurrence[]; completedTasks: Task[]; reflection: string; onToggleTask: (id: string, occurrenceDate?: string) => void; onDeleteTask: (id: string) => void; onSave: (text: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(reflection)
  const selectedDate = parseDate(date)
  return <section className="selected-day-history" aria-label="Selected day history">
    <div className="day-history-heading"><div><span className="section-kicker">DAY IN REVIEW</span><h2>{formatDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })}</h2></div><span className="day-history-count">{completedTasks.length} completed</span></div>
    <section className="selected-day-tasks"><div className="day-history-section-heading"><ListTodo size={16} /><h3>Tasks for this day</h3></div>{scheduledTasks.length === 0 ? <p className="day-history-empty">No tasks scheduled or due this day.</p> : <div className="task-table">{scheduledTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => onToggleTask(task.id, date)} onDelete={() => onDeleteTask(task.id)} />)}</div>}</section>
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

function SettingsPage({ canInstall, isInstalled, onInstall, profile, onSaveProfile }: { canInstall: boolean; isInstalled: boolean; onInstall: () => void; profile: Profile; onSaveProfile: (profile: Profile) => void }) {
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [showProfileEditor, setShowProfileEditor] = useState(false)
  const [aiConnection, setAiConnection] = useState<'checking' | 'configured' | 'setup-required' | 'unavailable'>(isNativeApp ? 'unavailable' : 'checking')
  useEffect(() => {
    if (isNativeApp) return
    let active = true
    void fetch('/api/chat')
      .then(async (response) => {
        if (!response.ok) throw new Error('AI status could not be checked.')
        const result: unknown = await response.json()
        if (typeof result !== 'object' || result === null || !('configured' in result) || typeof result.configured !== 'boolean') {
          throw new Error('AI status response was invalid.')
        }
        if (active) setAiConnection(result.configured ? 'configured' : 'setup-required')
      })
      .catch(() => {
        if (active) setAiConnection('unavailable')
      })
    return () => { active = false }
  }, [])
  return <div className="standard-page settings-page"><PageHeading eyebrow="MAKE IT YOURS" title="Settings" subtitle="A few details about your space." /><section className="settings-list">
    <div className="settings-row"><span className="settings-row-icon"><Download size={18} /></span><div><strong>Install PULSE OS</strong><small>{isInstalled ? 'PULSE is installed on this device.' : 'Keep your daily workspace close at hand.'}</small></div>{isInstalled ? <span className="settings-status">INSTALLED</span> : <button className="button button-secondary install-button" onClick={() => canInstall ? onInstall() : setShowInstallHelp((current) => !current)}>{canInstall ? 'Install app' : 'How to install'}</button>}</div>
    {showInstallHelp && !canInstall && <div className="install-help" role="status"><strong>Add PULSE to your Home Screen</strong><p>On iPhone or iPad, open the browser Share menu and choose “Add to Home Screen.” On Android or desktop, open the browser menu and choose “Install app” or “Install PULSE OS.” Use the HTTPS site for installation.</p></div>}
    <div className="settings-row profile-settings-row"><span className="settings-row-icon"><span className="avatar">{profile.name.trim().charAt(0).toUpperCase() || 'P'}</span></span><div><strong>{profile.name || 'Personal space'}</strong><small>{[profile.email, profile.timeZone].filter(Boolean).join(' · ') || 'Add your name and a few details.'}</small></div><button className="button button-secondary profile-edit-button" onClick={() => setShowProfileEditor(true)}>Edit profile</button></div>
    <div className="settings-row"><span className="settings-row-icon"><Leaf size={18} /></span><div><strong>Appearance</strong><small>Light, quiet, and ready for the day.</small></div><span className="settings-status">LIGHT</span></div><div className="settings-row"><span className="settings-row-icon"><Sparkles size={18} /></span><div><strong>AI planning</strong><small>{isNativeApp ? nativeAiMessage : aiConnection === 'configured' ? 'The server-side OpenAI key is configured.' : aiConnection === 'setup-required' ? 'Add OPENAI_API_KEY to Vercel environment settings.' : aiConnection === 'checking' ? 'Checking the server-side AI setup.' : 'The AI API route is unavailable in this environment.'}</small></div><span className={`settings-status ${aiConnection === 'configured' ? '' : 'offline-status'}`}>{aiConnection === 'configured' ? 'KEY CONFIGURED' : aiConnection === 'checking' ? 'CHECKING' : aiConnection === 'setup-required' ? 'SETUP REQUIRED' : 'UNAVAILABLE'}</span></div><div className="settings-row"><span className="settings-row-icon"><Settings size={18} /></span><div><strong>Data & privacy</strong><small>{isNativeApp ? 'Profile and planning data are stored in this app on your device.' : 'Profile and prototype data are stored in this browser only.'}</small></div><span className="settings-status">ON THIS DEVICE</span></div></section><div className="settings-version">PULSE OS <span>·</span> UI PREVIEW</div>
    {showProfileEditor && <ProfileModal profile={profile} onClose={() => setShowProfileEditor(false)} onSave={(nextProfile) => { onSaveProfile(nextProfile); setShowProfileEditor(false) }} />}
  </div>
}

function ProfileModal({ profile, onClose, onSave }: { profile: Profile; onClose: () => void; onSave: (profile: Profile) => void }) {
  const [name, setName] = useState(profile.name)
  const [email, setEmail] = useState(profile.email)
  const [timeZone, setTimeZone] = useState(profile.timeZone)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave({ name: name.trim(), email: email.trim(), timeZone: timeZone.trim() })
  }
  return <Modal onClose={onClose}>
    <form className="modal-content profile-modal-content" onSubmit={submit}>
      <div className="modal-eyebrow">YOUR PERSONAL SPACE</div>
      <div className="modal-title-row"><h2>Edit profile</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <label className="form-field"><span>Name</span><input autoFocus autoComplete="name" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} placeholder="How should Pulse address you?" /></label>
      <label className="form-field"><span>Email <small className="field-hint">Optional</small></span><input type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
      <label className="form-field"><span>Time zone</span><input maxLength={80} value={timeZone} onChange={(event) => setTimeZone(event.target.value)} placeholder="e.g. Asia/Kolkata" /></label>
      <p className="profile-local-note">These details are saved only in this browser and are not sent to Pulse AI.</p>
      <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save profile</button></div>
    </form>
  </Modal>
}

function TaskModal({ projects, goals, initialRoutine, initialProjectId, initialGoalId, createdProjectId, createdGoalId, onCreateProject, onCreateGoal, onClose, onAdd }: { projects: Project[]; goals: Goal[]; initialRoutine: boolean; initialProjectId: string; initialGoalId: string; createdProjectId: string; createdGoalId: string; onCreateProject: () => void; onCreateGoal: (projectId?: string) => void; onClose: () => void; onAdd: (title: string, date: string, priority: Task['priority'], scheduledAt: string, projectId: string, goalId: string, isRoutine: boolean, recurrence: Recurrence, endDate: string, repeatDays: number[]) => void }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayKey())
  const [priority, setPriority] = useState<Task['priority']>('medium')
  const [scheduled, setScheduled] = useState(false)
  const [time, setTime] = useState('09:00')
  const [projectId, setProjectId] = useState(initialProjectId)
  const [goalId, setGoalId] = useState(initialGoalId)
  const [isRoutine, setIsRoutine] = useState(initialRoutine)
  const [recurrence, setRecurrence] = useState<Recurrence>('daily')
  const [endDate, setEndDate] = useState('')
  const [repeatDays, setRepeatDays] = useState<number[]>([])
  useEffect(() => { if (createdProjectId) setProjectId(createdProjectId) }, [createdProjectId])
  useEffect(() => { if (createdGoalId) setGoalId(createdGoalId) }, [createdGoalId])
  const selectedGoal = goals.find((goal) => goal.id === goalId)
  const selectedProjectId = selectedGoal?.projectId || projectId
  const selectedProject = projects.find((project) => project.id === selectedProjectId)
  const deadline = selectedProject && projectEnd(selectedProject)
  const availableGoals = goals.filter((goal) => !selectedProjectId || goal.projectId === selectedProjectId)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !date || (deadline && date > deadline) || (isRoutine && endDate && (endDate < date || Boolean(deadline && endDate > deadline))) || (isRoutine && recurrence === 'weekdays' && repeatDays.length === 0)) return
    onAdd(title.trim(), date, priority, scheduled ? new Date(`2000-01-01T${time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '', selectedProjectId, goalId, isRoutine, recurrence, endDate, repeatDays)
  }
  return <Modal onClose={onClose}>
    <form className="modal-content" onSubmit={submit}><div className="modal-eyebrow">{isRoutine ? 'A REPEATABLE NEXT STEP' : 'A SMALL NEXT STEP'}</div><div className="modal-title-row"><h2>{isRoutine ? 'Add a routine' : 'Add a task'}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <label className="form-field"><span>What needs doing?</span><input autoFocus maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give it a clear name" /></label>
      <div className="form-columns"><label className="form-field"><span>{isRoutine ? 'Starts on' : 'Due date'}{deadline && <small className="field-hint">Project deadline: {formatDate(parseDate(deadline), { month: 'short', day: 'numeric', year: 'numeric' })}</small>}</span><input type="date" required max={deadline} value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="form-field"><span>Priority</span><select value={priority} onChange={(event) => setPriority(event.target.value as Task['priority'])}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div>
      <div className="form-columns hierarchy-fields"><div className="form-field"><div className="field-label-row"><span id="task-project-label">Project</span>{projects.length === 0 && <button className="field-action" type="button" onClick={onCreateProject}><Plus size={12} /> Create project</button>}</div><select aria-labelledby="task-project-label" value={selectedProjectId} onChange={(event) => { if (event.target.value === '__create_project__') { onCreateProject(); return } setProjectId(event.target.value); setGoalId('') }}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}<option value="__create_project__">+ Create a project...</option></select></div><div className="form-field"><div className="field-label-row"><span id="task-goal-label">Goal</span>{availableGoals.length === 0 && <button className="field-action" type="button" onClick={() => onCreateGoal(selectedProjectId)}><Plus size={12} /> Create goal</button>}</div><select aria-labelledby="task-goal-label" value={goalId} onChange={(event) => { if (event.target.value === '__create_goal__') { onCreateGoal(selectedProjectId); return } const nextGoal = goals.find((goal) => goal.id === event.target.value); setGoalId(event.target.value); if (nextGoal?.projectId) setProjectId(nextGoal.projectId) }}><option value="">No goal</option>{availableGoals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}<option value="__create_goal__">+ Create a goal...</option></select></div></div>
      <label className="schedule-toggle"><input type="checkbox" checked={isRoutine} onChange={(event) => setIsRoutine(event.target.checked)} /><span className="custom-checkbox"><Check size={12} /></span><span><strong>Repeatable routine</strong><small>This task stays linked to its project or goal.</small></span></label>
      {isRoutine && <>
        <label className="form-field"><span>Ends on <small className="field-hint">Optional</small></span><input type="date" min={date || undefined} max={deadline} value={endDate} onChange={(event) => setEndDate(event.target.value)} /><small className="field-hint">{deadline ? 'Leave blank to repeat until the project deadline.' : 'Leave blank to repeat indefinitely.'}</small></label>
        <label className="form-field routine-frequency"><span>Repeat</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value as Recurrence)}><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="weekdays">Choose days of the week</option></select><small className="field-hint">Weekly and monthly routines use this task's start day.</small></label>
        {recurrence === 'weekdays' && <fieldset className="routine-days"><legend>Repeat on</legend><div>{weekdays.map(({ day, short, name }) => <label key={day}><input type="checkbox" checked={repeatDays.includes(day)} onChange={(event) => setRepeatDays((current) => event.target.checked ? [...current, day] : current.filter((value) => value !== day))} /><span aria-hidden="true">{short}</span><span className="routine-day-name">{name}</span></label>)}</div>{repeatDays.length === 0 && <small role="alert">Choose at least one day.</small>}</fieldset>}
      </>}
      <label className="schedule-toggle"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /><span className="custom-checkbox"><Check size={12} /></span><span><strong>Give it a time</strong><small>A due date alone won't put this on your calendar.</small></span></label>
      {scheduled && <label className="form-field time-field"><span>Scheduled time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>}
      <div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={!title.trim() || (isRoutine && recurrence === 'weekdays' && repeatDays.length === 0)}><Plus size={15} /> {isRoutine ? 'Add routine' : 'Add task'}</button></div>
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

type ChatMessage = { id: string; role: 'user' | 'assistant' | 'error'; text: string; plan?: SuggestedPlan; planApplied?: boolean }
type ChatConversation = { id: string; title: string; messages: ChatMessage[] }
type ApiChatMessage = { role: 'user' | 'assistant'; content: string }

function newConversation(): ChatConversation {
  return { id: crypto.randomUUID(), title: 'New chat', messages: [] }
}

function readChatHistory(): ChatConversation[] {
  const raw = localStorage.getItem('pulse.chats')
  if (!raw) return []
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('Saved chats have an invalid format.')
  return parsed.map((chat: unknown) => {
    if (typeof chat !== 'object' || chat === null || !('id' in chat) || typeof chat.id !== 'string' || !('title' in chat) || typeof chat.title !== 'string' || !('messages' in chat) || !Array.isArray(chat.messages)) throw new Error('Saved chats have an invalid format.')
    const messages: ChatMessage[] = chat.messages.map((message: unknown) => {
      if (typeof message !== 'object' || message === null || !('id' in message) || typeof message.id !== 'string' || !('role' in message) || (message.role !== 'user' && message.role !== 'assistant' && message.role !== 'error') || !('text' in message) || typeof message.text !== 'string') throw new Error('Saved chats have an invalid format.')
      const plan = 'plan' in message && message.plan !== undefined ? parseSuggestedPlan(message.plan) : undefined
      if (plan === null) throw new Error('A saved plan has an invalid format.')
      return { id: message.id, role: message.role, text: message.text, plan, planApplied: 'planApplied' in message && message.planApplied === true }
    })
    return { id: chat.id, title: chat.title, messages }
  })
}

function workspaceSnapshot(projects: Project[], goals: Goal[], tasks: Task[]) {
  const snapshot = {
    projects: projects.slice(0, 8).map((project) => ({ name: project.name, deadline: projectEnd(project) || null })),
    goals: goals.slice(0, 12).map((goal) => ({ name: goal.name, project: projects.find((project) => project.id === goal.projectId)?.name || null })),
    tasks: tasks.slice(0, 20).map((task) => ({ title: task.title, date: task.date, completed: task.isRoutine ? task.completedDates?.includes(todayKey()) ?? false : task.completed, routine: task.isRoutine ?? false, project: projects.find((project) => project.id === task.projectId)?.name || null, goal: goals.find((goal) => goal.id === task.goalId)?.name || null })),
    note: 'This snapshot is limited to the first 8 projects, 12 goals, and 20 tasks. It may be incomplete.',
  }
  let encoded = JSON.stringify(snapshot)
  while (encoded.length > 5000 && (snapshot.tasks.length || snapshot.goals.length || snapshot.projects.length)) {
    if (snapshot.tasks.length) snapshot.tasks.pop()
    else if (snapshot.goals.length) snapshot.goals.pop()
    else snapshot.projects.pop()
    encoded = JSON.stringify(snapshot)
  }
  return encoded
}

function AskModal({ onClose, profileInitial, projects, goals, tasks, onApplyPlan }: { onClose: () => void; profileInitial: string; projects: Project[]; goals: Goal[]; tasks: Task[]; onApplyPlan: (plan: SuggestedPlan) => void }) {
  const [draft, setDraft] = useState('')
  const [storageError, setStorageError] = useState('')
  const [conversations, setConversations] = useState<ChatConversation[]>(() => {
    try { return readChatHistory() } catch (error) {
      console.error('Could not read saved Pulse chats:', error)
      return []
    }
  })
  const [storageReadable] = useState(() => {
    try { readChatHistory(); return true } catch { return false }
  })
  const [activeId, setActiveId] = useState(() => {
    try { return readChatHistory()[0]?.id ?? '' } catch { return '' }
  })
  const [shareWorkspace, setShareWorkspace] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [deleteChatId, setDeleteChatId] = useState('')
  const [reviewMessageId, setReviewMessageId] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [aiConnection, setAiConnection] = useState<'checking' | 'configured' | 'connected' | 'setup-required' | 'unavailable' | 'sending'>('checking')
  const chatEndRef = useRef<HTMLDivElement>(null)
  const historyMenuRef = useRef<HTMLButtonElement>(null)
  const historyCloseRef = useRef<HTMLButtonElement>(null)
  const activeChat = conversations.find((chat) => chat.id === activeId)
  const messages = activeChat?.messages ?? []
  useEffect(() => {
    if (!storageReadable) return
    try {
      localStorage.setItem('pulse.chats', JSON.stringify(conversations))
      setStorageError('')
    } catch (error) {
      console.error('Could not save Pulse chats:', error)
      setStorageError('Chat history could not be saved in this browser. Your current conversation may be lost.')
    }
  }, [conversations, storageReadable])
  useEffect(() => { chatEndRef.current?.scrollIntoView({ block: 'end' }) }, [messages])
  useEffect(() => {
    let active = true
    void fetch('/api/chat')
      .then(async (response) => {
        if (!response.ok) throw new Error('AI status could not be checked.')
        const result: unknown = await response.json()
        if (typeof result !== 'object' || result === null || !('configured' in result) || typeof result.configured !== 'boolean') {
          throw new Error('AI status response was invalid.')
        }
        if (active) setAiConnection(result.configured ? 'configured' : 'setup-required')
      })
      .catch(() => {
        if (active) setAiConnection('unavailable')
      })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (reviewMessageId) setReviewMessageId('')
      else if (deleteChatId) {
        setDeleteChatId('')
        historyCloseRef.current?.focus()
      }
      else if (historyOpen) {
        setHistoryOpen(false)
        historyMenuRef.current?.focus()
      }
      else if (!isSending) onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose, isSending, reviewMessageId, deleteChatId, historyOpen])
  const closeHistory = () => {
    setHistoryOpen(false)
    historyMenuRef.current?.focus()
  }
  const updateChat = (id: string, update: (chat: ChatConversation) => ChatConversation) => setConversations((current) => current.map((chat) => chat.id === id ? update(chat) : chat))
  const sendMessage = async (event: FormEvent) => {
    event.preventDefault()
    if (isSending) return
    const text = draft.trim()
    if (!text) return
    const chat = activeChat ?? newConversation()
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', text }
    const history: ApiChatMessage[] = [...chat.messages, userMessage]
      .filter((message): message is ChatMessage & { role: 'user' | 'assistant' } => message.role === 'user' || message.role === 'assistant')
      .slice(-12)
      .map(({ role, text: content }) => ({ role, content: content.slice(0, 2000) }))
    while (history.length > 1 && history.reduce((total, item) => total + item.content.length, 0) > 8000) history.shift()
    if (activeChat) updateChat(chat.id, (current) => ({ ...current, title: current.messages.length ? current.title : text.slice(0, 50), messages: [...current.messages, userMessage] }))
    else {
      setConversations((current) => [{ ...chat, title: text.slice(0, 50), messages: [userMessage] }, ...current])
      setActiveId(chat.id)
    }
    setDraft('')
    setIsSending(true)
    setAiConnection('sending')
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, today: todayKey(), ...(shareWorkspace ? { workspaceContext: workspaceSnapshot(projects, goals, tasks) } : {}) }),
      })
      let result: unknown
      try {
        result = await response.json()
      } catch {
        throw new Error('Pulse AI returned an unreadable response. Check that the Vercel API route is deployed.')
      }
      if (typeof result !== 'object' || result === null) throw new Error('Pulse AI returned an unreadable response.')
      const payload = result as Record<string, unknown>
      if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Pulse AI could not complete the request.')
      const reply = payload.reply
      if (typeof reply !== 'string' || !reply.trim()) throw new Error('Pulse AI did not return a reply.')
      const plan = payload.plan === undefined ? undefined : parseSuggestedPlan(payload.plan)
      if (plan === null) throw new Error('Pulse AI returned an invalid plan. Please ask it to try again.')
      updateChat(chat.id, (current) => ({ ...current, messages: [...current.messages, { id: crypto.randomUUID(), role: 'assistant', text: reply.trim(), plan }] }))
      setAiConnection('connected')
    } catch (error) {
      updateChat(chat.id, (current) => ({ ...current, messages: [...current.messages, {
        id: crypto.randomUUID(),
        role: 'error',
        text: error instanceof Error ? error.message : 'Pulse AI could not complete the request. Please try again.',
      }] }))
      setAiConnection('unavailable')
    } finally {
      setIsSending(false)
    }
  }
  const startPrompt = (text: string) => setDraft(text)
  const statusLabel = aiConnection === 'connected' ? 'AI service connected' : aiConnection === 'configured' ? 'Server key configured' : aiConnection === 'sending' ? 'Pulse is thinking…' : aiConnection === 'checking' ? 'Checking AI service' : aiConnection === 'setup-required' ? 'Server key required' : 'AI service unavailable'
  const reviewing = messages.find((message) => message.id === reviewMessageId && message.plan && !message.planApplied)
  return <div className="ask-chat-shell" role="dialog" aria-modal="true" aria-label="Ask Pulse chat">
    <header className="chat-header"><div className="chat-header-left"><button ref={historyMenuRef} className="icon-button chat-history-toggle" aria-label="Open chat history" aria-expanded={historyOpen} aria-controls="chat-history" onClick={() => setHistoryOpen(true)}><Menu size={20} /></button><span className="ask-orbit large-orbit"><Sparkles size={19} /></span><div className="chat-title"><strong>Ask Pulse</strong><span><i />{statusLabel}</span></div></div><div className="chat-header-actions"><button className="icon-button" aria-label="Close chat" disabled={isSending} onClick={onClose}><X size={20} /></button></div></header>
    {historyOpen && <div className="chat-history-overlay">
      <button className="chat-history-scrim" aria-label="Close chat history" onClick={closeHistory} />
      <aside className="chat-history-drawer" id="chat-history" role="dialog" aria-modal="true" aria-labelledby="chat-history-title" onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        const first = buttons[0]
        const last = buttons.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }}>
        <div className="chat-history-heading"><div><span className="section-kicker">YOUR CONVERSATIONS</span><h2 id="chat-history-title">Chat history</h2></div><button ref={historyCloseRef} autoFocus className="icon-button" aria-label="Close chat history" onClick={closeHistory}><X size={19} /></button></div>
        <button className="button button-secondary chat-history-new" disabled={isSending} onClick={() => { setActiveId(''); setDraft(''); setShareWorkspace(false); closeHistory() }}><Plus size={15} /> New chat</button>
        <p className="chat-history-note">Chats are saved in this browser.</p>
        <nav className="chat-history-list" aria-label="Previous chats">
          {conversations.length === 0 ? <p className="chat-history-empty">Your conversations will appear here.</p> : conversations.map((chat) => <div className={`chat-history-item ${chat.id === activeId ? 'active' : ''}`} key={chat.id}>
            <button className="chat-history-select" aria-current={chat.id === activeId ? 'true' : undefined} disabled={isSending} onClick={() => { setActiveId(chat.id); setDraft(''); setShareWorkspace(false); closeHistory() }}>{chat.title}</button>
            <button className="icon-button chat-history-delete" aria-label={`Delete chat ${chat.title}`} disabled={isSending} onClick={() => setDeleteChatId(chat.id)}><Trash2 size={15} /></button>
          </div>)}
        </nav>
      </aside>
    </div>}
    {(!storageReadable || storageError) && <div role="alert" className="chat-storage-error">{storageError || 'Saved chats could not be read. They have not been overwritten; new chats cannot be saved until the storage issue is resolved.'}</div>}
    <main className={`chat-scroll ${messages.length === 0 ? 'chat-scroll-empty' : ''}`}>
      {messages.length === 0 ? <div className="chat-welcome"><span className="chat-welcome-mark"><Sparkles size={21} /></span><div className="eyebrow">A THOUGHT, A QUESTION, A PLACE TO BEGIN</div><h1>What are we<br />working towards?</h1><p>Tell Pulse where you are and where you want to go. Together, you can identify the gaps and build a realistic plan.</p><div className="chat-starters"><button onClick={() => startPrompt('Help me assess the gap between where I am and where I want to be.')}>Assess my gap <ArrowRight size={14} /></button><button onClick={() => startPrompt('Help me think through a project I want to start.')}>Think through a project <ArrowRight size={14} /></button><button onClick={() => startPrompt('Help me make a realistic plan for today.')}>Plan my day <ArrowRight size={14} /></button></div></div> : <div className="chat-thread">{messages.map((message) => {
        if (message.role === 'user') return <div className="chat-message chat-user-message" key={message.id}><div className="chat-user-bubble">{message.text}</div><span className="chat-user-avatar">{profileInitial}</span></div>
        if (message.role === 'assistant') return <div className="chat-assistant-message" key={message.id}><ReactMarkdown skipHtml components={{ a: ({ children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>, img: () => null }}>{message.text}</ReactMarkdown>{message.plan && (message.planApplied ? <p className="chat-plan-applied">Plan added to your workspace.</p> : <button type="button" className="button button-secondary chat-review-button" onClick={() => setReviewMessageId(message.id)}>Review proposed plan</button>)}</div>
        return <div className="chat-offline-notice" key={message.id} role="status"><Sparkles size={15} /><span>{message.text}</span></div>
      })}{isSending && <div className="chat-thinking" role="status"><Sparkles size={14} /> Pulse is thinking…</div>}<div ref={chatEndRef} /></div>}
    </main>
    <form className="chat-composer-area" onSubmit={sendMessage}><label className="chat-context-option"><input type="checkbox" checked={shareWorkspace} onChange={(event) => setShareWorkspace(event.target.checked)} disabled={isSending} /> Include a limited snapshot of my projects, goals, and tasks with each message in this chat</label><div className="chat-composer-wrap"><textarea aria-label="Message Pulse" autoFocus rows={1} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} placeholder="Message Pulse…" /><button className="chat-send-button" type="submit" aria-label={isSending ? 'Pulse is responding' : 'Send message'} disabled={!draft.trim() || isSending}><ArrowUp size={18} /></button></div><div className="chat-composer-status"><span>Messages{shareWorkspace ? ' and the selected workspace snapshot are' : ' are'} sent to OpenAI. Chats are stored on this device.</span><span>{statusLabel}</span></div></form>
    {deleteChatId && <div className="chat-dialog-backdrop"><div className="chat-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-chat-title"><h2 id="delete-chat-title">Delete this chat?</h2><p>The saved conversation will be removed from this browser.</p><div className="modal-actions"><button className="button button-primary" autoFocus onClick={() => { setDeleteChatId(''); historyCloseRef.current?.focus() }}>No, keep it</button><button className="button button-secondary" onClick={() => { setConversations((current) => current.filter((chat) => chat.id !== deleteChatId)); if (activeId === deleteChatId) setActiveId(''); setDeleteChatId(''); historyCloseRef.current?.focus() }}>Yes, delete</button></div></div></div>}
    {reviewing?.plan && <PlanReview plan={reviewing.plan} onCancel={() => setReviewMessageId('')} onConfirm={(plan) => { onApplyPlan(plan); updateChat(activeId, (chat) => ({ ...chat, messages: chat.messages.map((message) => message.id === reviewing.id ? { ...message, plan, planApplied: true } : message) })); setReviewMessageId('') }} />}
  </div>
}

function PlanReview({ plan, onCancel, onConfirm }: { plan: SuggestedPlan; onCancel: () => void; onConfirm: (plan: SuggestedPlan) => void }) {
  const [edited, setEdited] = useState(plan)
  const [error, setError] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseSuggestedPlan(edited)
    if (!parsed || parsed.goals.some((goal) => goal.tasks.some((task) => !validPlanDate(task.date) || task.date < todayKey() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time)))) {
      setError('Give every project, goal, and task a name, and choose a future or current date and time for each task.')
      return
    }
    onConfirm(parsed)
  }
  const updateGoal = (index: number, update: (goal: SuggestedPlan['goals'][number]) => SuggestedPlan['goals'][number]) => {
    setEdited((current) => ({ ...current, goals: current.goals.map((goal, goalIndex) => goalIndex === index ? update(goal) : goal) }))
  }
  return <div className="chat-dialog-backdrop"><form className="chat-dialog plan-review" role="dialog" aria-modal="true" aria-labelledby="plan-review-title" onSubmit={submit}>
    <div className="modal-eyebrow">NOTHING IS ADDED UNTIL YOU CONFIRM</div>
    <h2 id="plan-review-title">Review your plan</h2>
    <p>Edit the proposed project, goals, and tasks. Choose a date and time for each task; these will appear in Pulse’s calendar, not an external calendar.</p>
    <label className="form-field"><span>Project</span><input required maxLength={80} value={edited.projectName} onChange={(event) => setEdited((current) => ({ ...current, projectName: event.target.value }))} /></label>
    {edited.goals.map((goal, goalIndex) => <fieldset className="plan-review-goal" key={goalIndex}><legend>Goal {goalIndex + 1}</legend>
      <label className="form-field"><span>Goal name</span><input required maxLength={80} value={goal.name} onChange={(event) => updateGoal(goalIndex, (current) => ({ ...current, name: event.target.value }))} /></label>
      {goal.tasks.map((task, taskIndex) => <div className="plan-review-task" key={taskIndex}>
        <label className="form-field"><span>Task {taskIndex + 1}</span><input required maxLength={120} value={task.title} onChange={(event) => updateGoal(goalIndex, (current) => ({ ...current, tasks: current.tasks.map((item, index) => index === taskIndex ? { ...item, title: event.target.value } : item) }))} /></label>
        <div className="form-columns"><label className="form-field"><span>Date</span><input type="date" required min={todayKey()} value={task.date} onChange={(event) => updateGoal(goalIndex, (current) => ({ ...current, tasks: current.tasks.map((item, index) => index === taskIndex ? { ...item, date: event.target.value } : item) }))} /></label><label className="form-field"><span>Time</span><input type="time" required value={task.time} onChange={(event) => updateGoal(goalIndex, (current) => ({ ...current, tasks: current.tasks.map((item, index) => index === taskIndex ? { ...item, time: event.target.value } : item) }))} /></label></div>
      </div>)}
    </fieldset>)}
    {error && <p className="plan-review-error" role="alert">{error}</p>}
    <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary">Add plan to Pulse</button></div>
  </form></div>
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