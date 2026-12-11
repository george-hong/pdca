export type TaskCategory = 'work' | 'habit'

export type TaskStatus = 'planned' | 'in_progress' | 'done' | 'deferred'

export interface PdcaTask {
  id: string
  date: string
  category: TaskCategory
  isUnplanned: boolean
  title: string
  planStart: string
  planMinutes: number
  actualStart: string
  actualMinutes: number
  status: TaskStatus
  planNote: string
  actualNote: string
  checkReason: string
}

export interface HabitLogEntry {
  done: boolean
  actualMinutes: number
}

export interface PdcaHabit {
  id: string
  name: string
  targetMinutes: number
  logs: Record<string, HabitLogEntry>
}

export interface DailyReview {
  wins: string
  blockers: string
  actNext: string
}

export interface WorkspacePayload {
  date: string
  tasks: PdcaTask[]
  habits: PdcaHabit[]
  review: DailyReview
}

export interface BackupPayload {
  tasks: PdcaTask[]
  habits: PdcaHabit[]
  reviews: Record<string, DailyReview>
}
