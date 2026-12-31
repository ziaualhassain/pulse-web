export type SuggestedTask = { title: string; date: string; time: string }
export type SuggestedGoal = { name: string; tasks: SuggestedTask[] }
export type SuggestedPlan = { summary: string; projectName: string; goals: SuggestedGoal[] }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isText = (value: unknown, maxLength: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength

export function validPlanDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function parseSuggestedPlan(value: unknown): SuggestedPlan | null {
  if (!isRecord(value) || !isText(value.summary, 3000) || !isText(value.projectName, 80) || !Array.isArray(value.goals) || value.goals.length < 1 || value.goals.length > 4) return null
  const goals: SuggestedGoal[] = []
  let taskCount = 0
  for (const goal of value.goals) {
    if (!isRecord(goal) || !isText(goal.name, 80) || !Array.isArray(goal.tasks) || goal.tasks.length < 1 || goal.tasks.length > 8) return null
    const tasks: SuggestedTask[] = []
    for (const task of goal.tasks) {
      if (!isRecord(task) || !isText(task.title, 120) || typeof task.date !== 'string' || (task.date !== '' && !validPlanDate(task.date)) || typeof task.time !== 'string' || (task.time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time))) return null
      tasks.push({ title: task.title.trim(), date: task.date, time: task.time })
      taskCount += 1
      if (taskCount > 15) return null
    }
    goals.push({ name: goal.name.trim(), tasks })
  }
  return { summary: value.summary.trim(), projectName: value.projectName.trim(), goals }
}
