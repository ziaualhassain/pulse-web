import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowRight, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronLeft,
  ChevronRight, Circle, Clock3, Compass, FolderKanban, Heart, Leaf,
  ListTodo, Menu, MoreHorizontal, Plus, Search, Settings, Sparkles, Target, X,
} from 'lucide-react'

type Page = 'today' | 'plan' | 'calendar' | 'insights' | 'settings'
type PlanTab = 'Overview' | 'Goals' | 'Projects' | 'Areas' | 'Tasks' | 'Routines' | 'Ask Pulse'
type Task = {
  id: string
  title: string
  date: string
  priority: 'low' | 'medium' | 'high'
  completed: boolean
  scheduledAt: string
  createdAt: string
  completedAt: string
}
type Area = { id: string; name: string; color: string; archived?: boolean }
type CollectionKind = 'Goals' | 'Projects' | 'Routines'
type PlanItem = { id: string; name: string; createdAt: string }
type PlanCollections = Record<CollectionKind, PlanItem[]>

const navItems: { id: Page; label: string; icon: typeof Compass }[] = [
  { id: 'today', label: 'Today', icon: CheckCircle2 },
  { id: 'plan', label: 'Plan', icon: Compass },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'insights', label: 'Insights', icon: Activity },
]
const planTabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Areas', 'Tasks', 'Routines', 'Ask Pulse']
const planTabForPath = (segment?: string): PlanTab => segment === 'ai' ? 'Ask Pulse' : planTabs.find((tab) => tab.toLowerCase() === segment?.replaceAll('-', ' ')) ?? 'Overview'
const colors = ['#8ea97d', '#d39a62', '#8298b3', '#b88488', '#8da7a4']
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

function App() {
  const [page, setPage] = useState<Page>(() => {
    const path = window.location.pathname.split('/').filter(Boolean)[0]
    return path === 'plan' || path === 'calendar' || path === 'insights' || path === 'settings' ? path : 'today'
  })
  const [planTab, setPlanTab] = useState<PlanTab>(() => {
    const path = window.location.pathname.split('/').filter(Boolean)
    return path[0] === 'plan' && path[1] ? planTabForPath(path[1]) : 'Overview'
  })
  const [tasks, setTasks] = useState<Task[]>(() => readStorage('pulse.tasks', []))
  const [areas, setAreas] = useState<Area[]>(() => readStorage('pulse.areas', []))
  const [collections, setCollections] = useState<PlanCollections>(() => readStorage('pulse.collections', { Goals: [], Projects: [], Routines: [] }))
  const [reflections, setReflections] = useState<Record<string, string>>(() => readStorage('pulse.reflections', {}))
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [showAreaModal, setShowAreaModal] = useState(false)
  const [creationKind, setCreationKind] = useState<CollectionKind | null>(null)
  const [showAsk, setShowAsk] = useState(() => ['/plan/ask-pulse', '/plan/ai'].includes(window.location.pathname))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [taskSearch, setTaskSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState(todayKey())

  useEffect(() => { localStorage.setItem('pulse.tasks', JSON.stringify(tasks)) }, [tasks])
  useEffect(() => { localStorage.setItem('pulse.areas', JSON.stringify(areas)) }, [areas])
  useEffect(() => { localStorage.setItem('pulse.collections', JSON.stringify(collections)) }, [collections])
  useEffect(() => { localStorage.setItem('pulse.reflections', JSON.stringify(reflections)) }, [reflections])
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
  const addTask = (title: string, date: string, priority: Task['priority'], scheduledAt: string) => {
    setTasks((current) => [...current, {
      id: crypto.randomUUID(), title, date, priority, scheduledAt,
      completed: false, createdAt: todayKey(), completedAt: '',
    }])
    setShowTaskModal(false)
  }
  const toggleTask = (id: string) => setTasks((current) => current.map((task) => task.id === id ? {
    ...task,
    completed: !task.completed,
    completedAt: task.completed ? '' : todayKey(),
  } : task))
  const addArea = (name: string) => {
    setAreas((current) => [...current, { id: crypto.randomUUID(), name, color: colors[current.length % colors.length] }])
    setShowAreaModal(false)
  }
  const renameArea = (id: string, name: string) => setAreas((current) => current.map((area) => area.id === id ? { ...area, name } : area))
  const archiveArea = (id: string, archived: boolean) => setAreas((current) => current.map((area) => area.id === id ? { ...area, archived } : area))
  const reorderArea = (id: string, direction: -1 | 1) => setAreas((current) => {
    const index = current.findIndex((area) => area.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= current.length) return current
    const reordered = [...current]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    return reordered
  })
  const addPlanItem = (kind: CollectionKind, name: string) => {
    setCollections((current) => ({ ...current, [kind]: [...current[kind], { id: crypto.randomUUID(), name, createdAt: todayKey() }] }))
    setCreationKind(null)
  }
  const todayTasks = tasks.filter((task) => task.date === todayKey())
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
          <div className="sidebar-note"><span className="note-spark"><Sparkles size={15} /></span><p>A little clarity can change the shape of a day.</p><span className="note-byline">A NOTE TO SELF</span></div>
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
          {page === 'today' && <TodayPage tasks={todayTasks} completeToday={completeToday} toggleTask={toggleTask} onAddTask={() => setShowTaskModal(true)} onAsk={() => setShowAsk(true)} onViewTasks={() => navigate('plan', 'Tasks')} onSaveReflection={(text) => setReflections((current) => ({ ...current, [todayKey()]: text }))} />}
          {page === 'plan' && <PlanPage tab={planTab} setTab={changePlanTab} tasks={tasks} areas={areas} collections={collections} onAddTask={() => setShowTaskModal(true)} onAddArea={() => setShowAreaModal(true)} onRenameArea={renameArea} onArchiveArea={archiveArea} onReorderArea={reorderArea} onAddCollection={setCreationKind} onToggleTask={toggleTask} search={taskSearch} setSearch={setTaskSearch} onAsk={() => setShowAsk(true)} />}
          {page === 'calendar' && <CalendarPage tasks={tasks} selectedDate={selectedDate} setSelectedDate={setSelectedDate} onAddTask={() => setShowTaskModal(true)} />}
          {page === 'insights' && <InsightsPage tasks={tasks} reflections={reflections} />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => navigate(id)} aria-current={page === id ? 'page' : undefined}><Icon size={20} strokeWidth={1.8} /><span>{label}</span></button>)}
      </nav>

      {showTaskModal && <TaskModal onClose={() => setShowTaskModal(false)} onAdd={addTask} />}
      {showAreaModal && <TextModal title="Create an area" label="Area name" placeholder="What part of life does this belong to?" onClose={() => setShowAreaModal(false)} onSave={addArea} />}
      {creationKind && <TextModal title={`Create ${creationKind === 'Goals' ? 'a goal' : creationKind === 'Projects' ? 'a project' : 'a routine'}`} label="Name" placeholder={`What would you like to call this ${creationKind.slice(0, -1).toLowerCase()}?`} saveLabel={`Create ${creationKind.slice(0, -1).toLowerCase()}`} onClose={() => setCreationKind(null)} onSave={(name) => addPlanItem(creationKind, name)} />}
      {showAsk && <AskModal onClose={() => setShowAsk(false)} />}
    </div>
  )
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}</div>
}

function TodayPage({ tasks, completeToday, toggleTask, onAddTask, onAsk, onViewTasks, onSaveReflection }: { tasks: Task[]; completeToday: number; toggleTask: (id: string) => void; onAddTask: () => void; onAsk: () => void; onViewTasks: () => void; onSaveReflection: (text: string) => void }) {
  const [reflectionOpen, setReflectionOpen] = useState(false)
  const localToday = new Date()
  const visibleTasks = tasks.slice(0, 3)
  const remaining = tasks.length - visibleTasks.length
  return <div className="today-page">
    <div className="today-heading-row">
      <div className="today-heading">
        <div className="eyebrow date-eyebrow"><span className="date-dot" />{formatDate(localToday, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <h1>Make today<br className="mobile-break" /> count<span className="period">.</span></h1>
        <p>A little clarity for the things that matter.</p>
      </div>
      <button className="button button-secondary quick-add-top" onClick={onAddTask}><Plus size={16} /> Add a task</button>
    </div>

    <section className="focus-section">
      <div className="section-heading"><div><div className="section-kicker"><span className="kicker-line" /> YOUR FOCUS</div><h2>Today, at a glance</h2></div><span className="task-count">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span></div>
      {tasks.length === 0 ? <div className="empty-focus">
        <div className="empty-illustration"><span className="empty-sun" /><span className="empty-hill hill-one" /><span className="empty-hill hill-two" /><Leaf className="empty-leaf" size={22} strokeWidth={1.4} /></div>
        <div className="empty-copy"><h3>A little room to breathe.</h3><p>What's one thing you want to get done today?</p><button className="button button-primary" onClick={onAddTask}><Plus size={16} /> Add a task</button></div>
      </div> : <div className="focus-list">
        {visibleTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => toggleTask(task.id)} />)}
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

function TaskRow({ task, index, onToggle }: { task: Task; index: number; onToggle: () => void }) {
  return <div className={`task-row ${task.completed ? 'task-completed' : ''}`}>
    <button className="task-check" onClick={onToggle} aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}>{task.completed ? <CheckCircle2 size={21} /> : <Circle size={21} />}</button>
    <span className="task-index">0{index + 1}</span>
    <div className="task-main"><strong>{task.title}</strong><div className="task-meta"><span className={`priority-dot priority-${task.priority}`} />{task.priority} priority{task.scheduledAt && <><span className="meta-divider">·</span><Clock3 size={12} />{task.scheduledAt}</>}</div></div>
    {task.completed ? <span className="done-label">DONE</span> : <span className="task-date-label">TODAY</span>}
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

function PlanPage({ tab, setTab, tasks, areas, collections, onAddTask, onAddArea, onRenameArea, onArchiveArea, onReorderArea, onAddCollection, onToggleTask, search, setSearch, onAsk }: { tab: PlanTab; setTab: (tab: PlanTab) => void; tasks: Task[]; areas: Area[]; collections: PlanCollections; onAddTask: () => void; onAddArea: () => void; onRenameArea: (id: string, name: string) => void; onArchiveArea: (id: string, archived: boolean) => void; onReorderArea: (id: string, direction: -1 | 1) => void; onAddCollection: (kind: CollectionKind) => void; onToggleTask: (id: string) => void; search: string; setSearch: (value: string) => void; onAsk: () => void }) {
  const [areaMenuId, setAreaMenuId] = useState<string | null>(null)
  const [areaToRename, setAreaToRename] = useState<Area | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const tabs: PlanTab[] = ['Overview', 'Goals', 'Projects', 'Areas', 'Tasks', 'Routines']
  const filteredTasks = tasks.filter((task) => task.title.toLowerCase().includes(search.toLowerCase()))
  const activeAreas = areas.filter((area) => !area.archived)
  const archivedAreas = areas.filter((area) => area.archived)
  const visibleAreas = showArchived ? archivedAreas : activeAreas
  const collectionKind = (['Goals', 'Projects', 'Routines'] as const).find((kind) => kind === tab)
  const action = tab === 'Tasks' ? <button className="button button-primary" onClick={onAddTask}><Plus size={16} /> New task</button> : tab === 'Areas' ? <button className="button button-primary" onClick={onAddArea}><Plus size={16} /> New area</button> : collectionKind ? <button className="button button-primary" onClick={() => onAddCollection(collectionKind)}><Plus size={16} /> Create {collectionKind === 'Goals' ? 'a goal' : collectionKind === 'Projects' ? 'a project' : 'a routine'}</button> : undefined
  const areaActions = (area: Area) => areaMenuId === area.id && <div className="area-menu"><button onClick={() => { setAreaToRename(area); setAreaMenuId(null) }}>Rename</button><button onClick={() => { onReorderArea(area.id, -1); setAreaMenuId(null) }}>Move earlier</button><button onClick={() => { onReorderArea(area.id, 1); setAreaMenuId(null) }}>Move later</button><button onClick={() => { onArchiveArea(area.id, !area.archived); setShowArchived(false); setAreaMenuId(null) }}>{area.archived ? 'Restore' : 'Archive'}</button></div>
  return <div className="standard-page plan-page">
    <PageHeading eyebrow="MAKE SPACE FOR WHAT MATTERS" title="Plan" subtitle="Turn your intentions into progress." action={action} />
    <div className="plan-tabs" role="tablist" aria-label="Plan sections">
      {tabs.map((item) => <button role="tab" aria-selected={tab === item} className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}</button>)}
      <button className={`tab-ai ${tab === 'Ask Pulse' ? 'active' : ''}`} onClick={() => { setTab('Ask Pulse'); onAsk() }}><Sparkles size={14} /> Ask Pulse</button>
    </div>
    {tab === 'Overview' && <div className="plan-overview">
      <button className="plan-ai-banner" onClick={onAsk}><span className="banner-icon"><Sparkles size={19} /></span><span className="banner-copy"><strong>Start with an intention</strong><small>Think it through with Pulse, one step at a time.</small></span><span className="banner-cta">Ask Pulse <ArrowRight size={15} /></span></button>
      <div className="overview-columns">
        <section className="overview-section"><div className="overview-title"><div><span className="section-kicker">YOUR DIRECTION</span><h2>Goals & projects</h2></div><span className="subtle-count">{collections.Goals.length + collections.Projects.length}</span></div>{collections.Goals.length + collections.Projects.length === 0 ? <><div className="plan-empty-row"><span className="outline-symbol"><Target size={17} /></span><div><strong>No goals yet</strong><small>When you're ready, give an intention a name.</small></div><button onClick={() => setTab('Goals')} aria-label="Open goals"><ArrowRight size={16} /></button></div><div className="plan-empty-row"><span className="outline-symbol warm"><FolderKanban size={17} /></span><div><strong>No projects yet</strong><small>Projects can be independent, too.</small></div><button onClick={() => setTab('Projects')} aria-label="Open projects"><ArrowRight size={16} /></button></div></> : [...collections.Goals.map((item) => ({ ...item, kind: 'Goal' })), ...collections.Projects.map((item) => ({ ...item, kind: 'Project' }))].slice(0, 4).map((item) => <div className="plan-empty-row" key={item.id}><span className={`outline-symbol ${item.kind === 'Project' ? 'warm' : ''}`}>{item.kind === 'Goal' ? <Target size={17} /> : <FolderKanban size={17} />}</span><div><strong>{item.name}</strong><small>{item.kind} · created {formatDate(parseDate(item.createdAt), { month: 'short', day: 'numeric' })}</small></div><span className="item-kind-label">{item.kind.toUpperCase()}</span></div>)}</section>
        <section className="overview-section"><div className="overview-title"><div><span className="section-kicker">YOUR ORGANISATION</span><h2>Areas</h2></div><button className="text-action" onClick={onAddArea}><Plus size={14} /> Add</button></div>
          {activeAreas.length === 0 ? <button className="area-empty" onClick={onAddArea}><span className="area-add-icon"><Plus size={17} /></span><span><strong>Create your first area</strong><small>Make it yours. There are no preset categories.</small></span></button> : activeAreas.slice(0, 3).map((area) => <div className="area-list-row" key={area.id}><span className="area-color" style={{ background: area.color }} /><strong>{area.name}</strong><span className="area-item-count">PERSONAL</span><button aria-label={`More options for ${area.name}`} onClick={() => setAreaMenuId(areaMenuId === area.id ? null : area.id)}><MoreHorizontal size={17} /></button>{areaActions(area)}</div>)}
        </section>
      </div>
      <section className="recent-tasks"><div className="overview-title"><div><span className="section-kicker">KEEP IT MOVING</span><h2>Tasks</h2></div><button className="text-action" onClick={() => setTab('Tasks')}>View all <ArrowRight size={14} /></button></div>{tasks.length === 0 ? <div className="tasks-overview-empty"><ListTodo size={18} /><span>Nothing on your list yet.</span><button onClick={onAddTask}>Add a task <Plus size={14} /></button></div> : tasks.slice(0, 3).map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => onToggleTask(task.id)} />)}</section>
    </div>}
    {tab === 'Tasks' && <section className="tasks-full"><div className="task-toolbar"><label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" /></label><span className="task-total">{filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}</span></div>{filteredTasks.length === 0 ? <EmptyCollection icon={<ListTodo size={22} />} title={search ? 'No matching tasks.' : 'Nothing on your list yet.'} text={search ? 'Try a different search.' : 'Give your next step somewhere to land.'} action={!search && <button className="button button-secondary" onClick={onAddTask}><Plus size={15} /> Add a task</button>} /> : <div className="task-table">{filteredTasks.map((task, index) => <TaskRow key={task.id} task={task} index={index} onToggle={() => onToggleTask(task.id)} />)}</div>}</section>}
    {tab === 'Areas' && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">USER-DEFINED, ALWAYS</span><h2>Your areas</h2><p>Areas are the parts of life you want to keep in view. Name them your way.</p></div><div className="collection-actions">{archivedAreas.length > 0 && <button className="text-action" onClick={() => setShowArchived((current) => !current)}>{showArchived ? 'Show active' : `Archived (${archivedAreas.length})`}</button>}<button className="button button-secondary" onClick={onAddArea}><Plus size={15} /> Create an area</button></div></div>{visibleAreas.length === 0 ? <EmptyCollection icon={<Compass size={22} />} title={showArchived ? 'No archived areas.' : 'Your map starts here.'} text={showArchived ? 'Archived areas will stay here until you restore them.' : 'Create an area when a part of life needs a little more attention.'} action={!showArchived && <button className="button button-primary" onClick={onAddArea}><Plus size={15} /> Create your first area</button>} /> : <div className="area-grid">{visibleAreas.map((area) => <div className="area-card" key={area.id}><span className="area-color large" style={{ background: area.color }} /><span className="area-card-title">{area.name}</span><span className="area-card-meta">{area.archived ? 'ARCHIVED' : 'PERSONAL AREA'}</span><button aria-label={`More options for ${area.name}`} onClick={() => setAreaMenuId(areaMenuId === area.id ? null : area.id)}><MoreHorizontal size={18} /></button>{areaActions(area)}</div>)}</div>}</section>}
    {collectionKind && <section className="collection-section"><div className="collection-heading"><div><span className="section-kicker">YOUR OWN PACE</span><h2>{tab === 'Goals' ? 'Goals worth growing.' : tab === 'Projects' ? 'Make room for a project.' : 'Small things, done often.'}</h2><p>{tab === 'Goals' ? 'Choose a direction. The next steps can come later.' : tab === 'Projects' ? 'A project can stand on its own, or connect to a goal.' : 'Build gentle rhythms around what matters to you.'}</p></div></div>{collections[collectionKind].length === 0 ? <EmptyCollection icon={tab === 'Goals' ? <Target size={22} /> : tab === 'Projects' ? <FolderKanban size={22} /> : <Clock3 size={22} />} title={`No ${tab.toLowerCase()} yet.`} text="Nothing has been created here yet. Your space stays yours to shape." action={<button className="button button-primary" onClick={() => onAddCollection(collectionKind)}><Plus size={15} /> Create {tab === 'Goals' ? 'a goal' : tab === 'Projects' ? 'a project' : 'a routine'}</button>} /> : <div className="collection-items">{collections[collectionKind].map((item) => <div className="collection-item" key={item.id}><span className="collection-item-icon">{tab === 'Goals' ? <Target size={17} /> : tab === 'Projects' ? <FolderKanban size={17} /> : <Clock3 size={17} />}</span><span className="collection-item-copy"><strong>{item.name}</strong><small>Created {formatDate(parseDate(item.createdAt), { month: 'long', day: 'numeric' })}</small></span><span className="collection-item-kind">{tab === 'Goals' ? 'GOAL' : tab === 'Projects' ? 'PROJECT' : 'ROUTINE'}</span></div>)}</div>}</section>}
    {areaToRename && <TextModal title="Rename area" label="Area name" placeholder="Give this area a name" saveLabel="Save changes" onClose={() => setAreaToRename(null)} onSave={(name) => { onRenameArea(areaToRename.id, name); setAreaToRename(null) }} />}
  </div>
}

function EmptyCollection({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="collection-empty"><span className="collection-empty-icon">{icon}</span><h3>{title}</h3><p>{text}</p>{action}</div>
}

function CalendarPage({ tasks, selectedDate, setSelectedDate, onAddTask }: { tasks: Task[]; selectedDate: string; setSelectedDate: (date: string) => void; onAddTask: () => void }) {
  const [monthOffset, setMonthOffset] = useState(0)
  const [view, setView] = useState<'Month' | 'Week' | 'Day'>('Month')
  const base = new Date()
  const monthDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  const selectedDateObj = parseDate(selectedDate)
  const monthLabel = formatDate(view === 'Month' ? monthDate : selectedDateObj, { month: 'long', year: 'numeric' })
  const startOffset = (monthDate.getDay() + 6) % 7
  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate()
  const selectedTasks = tasks.filter((task) => task.date === selectedDate)
  const weekStart = new Date(selectedDateObj)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart)
    date.setDate(weekStart.getDate() + index)
    return { date, key: todayKey(date), count: tasks.filter((task) => task.date === todayKey(date)).length }
  })
  const calendarCells = Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - startOffset + 1
    if (day < 1 || day > daysInMonth) return null
    const key = todayKey(new Date(monthDate.getFullYear(), monthDate.getMonth(), day))
    return { day, key }
  })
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
    <div className="calendar-footnote"><span className="footnote-icon"><Clock3 size={15} /></span><p>Due dates and scheduled time are different. Nothing gets a calendar slot unless you choose one.</p></div>
  </div>
}

function InsightsPage({ tasks, reflections }: { tasks: Task[]; reflections: Record<string, string> }) {
  const [period, setPeriod] = useState<'Week' | 'Month'>('Week')
  const days = useMemo(() => Array.from({ length: period === 'Week' ? 7 : 30 }, (_, index) => {
    const date = new Date(); date.setDate(date.getDate() - (period === 'Week' ? 6 : 29) + index)
    return { key: todayKey(date), label: formatDate(date, { weekday: period === 'Week' ? 'short' : undefined, day: period === 'Week' ? undefined : 'numeric' }) }
  }), [period])
  const completed = tasks.filter((task) => task.completedAt)
  const perDay = days.map((day) => completed.filter((task) => task.completedAt === day.key).length)
  const max = Math.max(...perDay, 1)
  const hasActivity = completed.length > 0
  return <div className="standard-page insights-page">
    <PageHeading eyebrow="NOTICE THE DISTANCE" title="Insights" subtitle="Progress is easier to see when you pause long enough to look." />
    <div className="insights-tabs" role="tablist" aria-label="Insight period">{(['Week', 'Month'] as const).map((item) => <button key={item} role="tab" aria-selected={period === item} className={period === item ? 'active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div>
    <section className="insight-section"><div className="insight-section-heading"><div><span className="section-kicker">A SMALL MEASURE OF MOMENTUM</span><h2>Completed tasks</h2></div>{hasActivity && <span className="insight-total"><strong>{completed.length}</strong> {completed.length === 1 ? 'task' : 'tasks'}</span>}</div>
      {hasActivity ? <div className="chart-area"><div className="chart-y-labels"><span>{max}</span><span>{Math.ceil(max / 2)}</span><span>0</span></div><div className="chart-bars">{days.map((day, index) => <div className="chart-column" key={day.key}><div className="chart-bar-track"><span style={{ height: `${perDay[index] ? Math.max(12, perDay[index] / max * 100) : 0}%` }} /></div><span className="chart-label">{day.label}</span></div>)}</div></div> : <div className="insights-empty"><span className="insights-empty-icon"><Activity size={19} /></span><div><strong>No activity recorded yet.</strong><p>When you complete tasks, a picture of your momentum will start to take shape.</p></div></div>}
    </section>
    <section className="insight-section reflection-history"><div className="insight-section-heading"><div><span className="section-kicker">LOOKING BACK, GENTLY</span><h2>Reflections</h2></div><Heart size={17} className="muted-icon" /></div>{Object.keys(reflections).filter((key) => reflections[key].trim()).length === 0 ? <div className="insights-empty"><span className="insights-empty-icon warm-icon"><Heart size={18} /></span><div><strong>No reflections yet.</strong><p>A few honest words can be enough. There's no need to make a habit of it.</p></div></div> : Object.entries(reflections).filter(([, text]) => text.trim()).sort(([a], [b]) => b.localeCompare(a)).map(([date, text]) => <div className="reflection-entry" key={date}><span>{formatDate(parseDate(date), { month: 'short', day: 'numeric' })}</span><p>{text}</p></div>)}</section>
    <div className="insights-data-note"><span>DATA NOTE</span><p>Only activity recorded in this space is shown. No time tracking or goal data is connected.</p></div>
  </div>
}

function SettingsPage() {
  return <div className="standard-page settings-page"><PageHeading eyebrow="MAKE IT YOURS" title="Settings" subtitle="A few details about your space." /><section className="settings-list"><div className="settings-row"><span className="settings-row-icon"><span className="avatar">P</span></span><div><strong>Personal space</strong><small>Profile details are not connected yet.</small></div><span className="settings-status">LOCAL PREVIEW</span></div><div className="settings-row"><span className="settings-row-icon"><Leaf size={18} /></span><div><strong>Appearance</strong><small>Light, quiet, and ready for the day.</small></div><span className="settings-status">LIGHT</span></div><div className="settings-row"><span className="settings-row-icon"><Sparkles size={18} /></span><div><strong>AI planning</strong><small>Connect the planning service to work with Pulse.</small></div><span className="settings-status offline-status">NOT CONNECTED</span></div><div className="settings-row"><span className="settings-row-icon"><Settings size={18} /></span><div><strong>Data & privacy</strong><small>Prototype data is stored in this browser only.</small></div><span className="settings-status">ON THIS DEVICE</span></div></section><div className="settings-version">PULSE OS <span>·</span> UI PREVIEW</div></div>
}

function TaskModal({ onClose, onAdd }: { onClose: () => void; onAdd: (title: string, date: string, priority: Task['priority'], scheduledAt: string) => void }) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayKey())
  const [priority, setPriority] = useState<Task['priority']>('medium')
  const [scheduled, setScheduled] = useState(false)
  const [time, setTime] = useState('09:00')
  const submit = (event: FormEvent) => { event.preventDefault(); if (title.trim()) onAdd(title.trim(), date, priority, scheduled ? new Date(`2000-01-01T${time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '') }
  return <Modal onClose={onClose}>
    <form className="modal-content" onSubmit={submit}><div className="modal-eyebrow">A SMALL NEXT STEP</div><div className="modal-title-row"><h2>Add a task</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <label className="form-field"><span>What needs doing?</span><input autoFocus maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give it a clear name" /></label>
      <div className="form-columns"><label className="form-field"><span>Due date</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="form-field"><span>Priority</span><select value={priority} onChange={(event) => setPriority(event.target.value as Task['priority'])}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div>
      <label className="schedule-toggle"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /><span className="custom-checkbox"><Check size={12} /></span><span><strong>Give it a time</strong><small>A due date alone won't put this on your calendar.</small></span></label>
      {scheduled && <label className="form-field time-field"><span>Scheduled time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>}
      <div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={!title.trim()}><Plus size={15} /> Add task</button></div>
    </form>
  </Modal>
}

function TextModal({ title, label, placeholder, saveLabel = 'Create area', onClose, onSave }: { title: string; label: string; placeholder: string; saveLabel?: string; onClose: () => void; onSave: (value: string) => void }) {
  const [value, setValue] = useState('')
  return <Modal onClose={onClose}><form className="modal-content" onSubmit={(event) => { event.preventDefault(); if (value.trim()) onSave(value.trim()) }}><div className="modal-eyebrow">MAKE IT YOURS</div><div className="modal-title-row"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><label className="form-field"><span>{label}</span><input autoFocus maxLength={50} value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} /></label><div className="modal-footer"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!value.trim()}><Plus size={15} /> {saveLabel}</button></div></form></Modal>
}

function AskModal({ onClose }: { onClose: () => void }) {
  const [intention, setIntention] = useState('')
  const [submitted, setSubmitted] = useState(false)
  return <Modal onClose={onClose} wide><div className="ask-modal-content"><div className="ask-modal-top"><span className="ask-orbit large-orbit"><Sparkles size={19} /></span><button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button></div><div className="modal-eyebrow">A THOUGHT, A QUESTION, A PLACE TO BEGIN</div><h2>What are we<br />working towards?</h2><p>Tell me what's on your mind. We can work out the next steps together.</p><textarea autoFocus value={intention} onChange={(event) => { setIntention(event.target.value); setSubmitted(false) }} placeholder="I want to…" rows={4} /><div className="ask-modal-footer"><span><span className="connection-indicator" /> AI planning service not connected</span><button className="button button-primary" disabled={!intention.trim()} onClick={() => setSubmitted(true)}>Prepare a plan <ArrowRight size={15} /></button></div>{submitted && <div className="service-notice" role="status"><span><Sparkles size={17} /></span><p><strong>Your intention is still here.</strong><br />The planning service isn't connected in this preview, so nothing was sent or saved.</p></div>}</div></Modal>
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