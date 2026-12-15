'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, formatLocalDate } from '@/lib/date'
import type {
  BackupPayload,
  DailyReview,
  HabitLogEntry,
  PdcaHabit,
  PdcaTask,
  TaskCategory,
  TaskStatus,
  WorkspacePayload,
} from '@/types/pdca'

export type ActiveTab = 'daily' | 'overview' | 'habits' | 'review'

export interface AddTaskInput {
  date?: string
  category: TaskCategory
  isUnplanned?: boolean
  title: string
  planStart?: string
  planMinutes?: number
  actualStart?: string
  actualMinutes?: number
  status?: TaskStatus
  planNote?: string
  actualNote?: string
  checkReason?: string
}

export type TaskPatchPayload = Partial<Omit<PdcaTask, 'id'>>

export interface WorkspaceDataState {
  tasks: PdcaTask[]
  habits: PdcaHabit[]
  review: DailyReview
  taskSnapshots: Record<string, PdcaTask>
}

export type WorkspaceAction =
  | {
      type: 'WORKSPACE_LOADED'
      payload: Pick<WorkspacePayload, 'tasks' | 'habits' | 'review'>
    }
  | {
      type: 'TASK_ADDED'
      task: PdcaTask
    }
  | {
      type: 'TASK_OPTIMISTIC_PATCH'
      id: string
      patch: TaskPatchPayload
    }
  | {
      type: 'TASK_COMMIT_SUCCESS'
      id: string
      task: PdcaTask
    }
  | {
      type: 'TASK_ROLLBACK'
      id: string
    }
  | {
      type: 'TASK_DELETED'
      id: string
    }
  | {
      type: 'TASKS_DEFERRED'
      deferredTaskIds: string[]
      createdTasks: PdcaTask[]
      windowStartDate: string
      windowEndDate: string
    }
  | {
      type: 'HABIT_ADDED'
      habit: PdcaHabit
    }
  | {
      type: 'HABIT_DELETED'
      id: string
    }
  | {
      type: 'HABIT_LOG_SET'
      habitId: string
      date: string
      entry: HabitLogEntry | undefined
    }
  | {
      type: 'REVIEW_SAVED'
      review: DailyReview
    }

const EMPTY_REVIEW: DailyReview = {
  wins: '',
  blockers: '',
  actNext: '',
}

const TOAST_DURATION_MS = 2400

interface DeferTasksResult {
  deferredCount: number
  targetDate: string
  deferredTaskIds: string[]
  createdTasks: PdcaTask[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPdcaTask(val: unknown): val is PdcaTask {
  return (
    isRecord(val) &&
    typeof val.id === 'string' &&
    typeof val.date === 'string' &&
    typeof val.title === 'string'
  )
}

function isHabitLogEntry(val: unknown): val is HabitLogEntry {
  return (
    isRecord(val) &&
    typeof val.done === 'boolean' &&
    typeof val.actualMinutes === 'number'
  )
}

function isPdcaHabit(val: unknown): val is PdcaHabit {
  return (
    isRecord(val) &&
    typeof val.id === 'string' &&
    typeof val.name === 'string' &&
    typeof val.targetMinutes === 'number' &&
    isRecord(val.logs)
  )
}

function isDailyReview(val: unknown): val is DailyReview {
  return (
    isRecord(val) &&
    typeof val.wins === 'string' &&
    typeof val.blockers === 'string' &&
    typeof val.actNext === 'string'
  )
}

function isWorkspacePayload(val: unknown): val is WorkspacePayload {
  return (
    isRecord(val) &&
    typeof val.date === 'string' &&
    Array.isArray(val.tasks) &&
    Array.isArray(val.habits) &&
    isDailyReview(val.review)
  )
}

function isDeferTasksResult(val: unknown): val is DeferTasksResult {
  return (
    isRecord(val) &&
    typeof val.deferredCount === 'number' &&
    typeof val.targetDate === 'string' &&
    Array.isArray(val.deferredTaskIds) &&
    Array.isArray(val.createdTasks)
  )
}

export async function readJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return null
  }
}

export function extractErrorMessage(
  payload: unknown,
  fallback: string,
  status?: number
): string {
  if (isRecord(payload) && typeof payload.error === 'string' && payload.error.trim().length > 0) {
    return payload.error
  }
  return status !== undefined ? `${fallback}（HTTP ${status}）` : fallback
}

function redirectToLoginIfUnauthorized(status: number): boolean {
  if (status === 401 && typeof window !== 'undefined') {
    window.location.href = '/login'
    return true
  }
  return false
}

export function createInitialWorkspaceState(
  payload?: Partial<WorkspacePayload>
): WorkspaceDataState {
  return {
    tasks: payload?.tasks ? [...payload.tasks] : [],
    habits: payload?.habits
      ? payload.habits.map((habit) => ({
          ...habit,
          logs: { ...habit.logs },
        }))
      : [],
    review: payload?.review ? { ...payload.review } : { ...EMPTY_REVIEW },
    taskSnapshots: {},
  }
}

export function computeToggledHabitLog(habit: PdcaHabit, date: string): HabitLogEntry {
  const prevDone = Boolean(habit.logs[date]?.done)
  const nextDone = !prevDone
  return {
    done: nextDone,
    actualMinutes: nextDone ? habit.targetMinutes : 0,
  }
}

export function workspaceReducer(
  state: WorkspaceDataState,
  action: WorkspaceAction
): WorkspaceDataState {
  switch (action.type) {
    case 'WORKSPACE_LOADED': {
      return {
        tasks: [...action.payload.tasks],
        habits: action.payload.habits.map((habit) => ({
          ...habit,
          logs: { ...habit.logs },
        })),
        review: { ...action.payload.review },
        taskSnapshots: {},
      }
    }

    case 'TASK_ADDED': {
      return {
        ...state,
        tasks: [...state.tasks, action.task],
      }
    }

    case 'TASK_OPTIMISTIC_PATCH': {
      const targetIndex = state.tasks.findIndex((item) => item.id === action.id)
      if (targetIndex === -1) {
        return state
      }
      const existingTask = state.tasks[targetIndex]!
      const nextSnapshots =
        state.taskSnapshots[action.id] !== undefined
          ? state.taskSnapshots
          : {
              ...state.taskSnapshots,
              [action.id]: { ...existingTask },
            }

      const updatedTask: PdcaTask = {
        ...existingTask,
        ...action.patch,
        id: existingTask.id,
      }
      const nextTasks = [...state.tasks]
      nextTasks[targetIndex] = updatedTask

      return {
        ...state,
        tasks: nextTasks,
        taskSnapshots: nextSnapshots,
      }
    }

    case 'TASK_COMMIT_SUCCESS': {
      const nextSnapshots = { ...state.taskSnapshots }
      delete nextSnapshots[action.id]
      const exists = state.tasks.some((item) => item.id === action.id)
      const nextTasks = exists
        ? state.tasks.map((item) => (item.id === action.id ? action.task : item))
        : [...state.tasks, action.task]

      return {
        ...state,
        tasks: nextTasks,
        taskSnapshots: nextSnapshots,
      }
    }

    case 'TASK_ROLLBACK': {
      const snapshot = state.taskSnapshots[action.id]
      if (!snapshot) {
        return state
      }
      const nextSnapshots = { ...state.taskSnapshots }
      delete nextSnapshots[action.id]

      return {
        ...state,
        tasks: state.tasks.map((item) => (item.id === action.id ? { ...snapshot } : item)),
        taskSnapshots: nextSnapshots,
      }
    }

    case 'TASK_DELETED': {
      const nextSnapshots = { ...state.taskSnapshots }
      delete nextSnapshots[action.id]
      return {
        ...state,
        tasks: state.tasks.filter((item) => item.id !== action.id),
        taskSnapshots: nextSnapshots,
      }
    }

    case 'TASKS_DEFERRED': {
      const deferredIdSet = new Set(action.deferredTaskIds)
      const updatedExisting = state.tasks.map((task) =>
        deferredIdSet.has(task.id) ? { ...task, status: 'deferred' as const } : task
      )
      const inWindowCreated = action.createdTasks.filter(
        (task) => task.date >= action.windowStartDate && task.date <= action.windowEndDate
      )
      return {
        ...state,
        tasks:
          inWindowCreated.length > 0
            ? [...updatedExisting, ...inWindowCreated]
            : updatedExisting,
      }
    }

    case 'HABIT_ADDED': {
      return {
        ...state,
        habits: [...state.habits, { ...action.habit, logs: { ...action.habit.logs } }],
      }
    }

    case 'HABIT_DELETED': {
      return {
        ...state,
        habits: state.habits.filter((item) => item.id !== action.id),
      }
    }

    case 'HABIT_LOG_SET': {
      return {
        ...state,
        habits: state.habits.map((habit) => {
          if (habit.id !== action.habitId) {
            return habit
          }
          const nextLogs = { ...habit.logs }
          if (action.entry === undefined) {
            delete nextLogs[action.date]
          } else {
            nextLogs[action.date] = { ...action.entry }
          }
          return {
            ...habit,
            logs: nextLogs,
          }
        }),
      }
    }

    case 'REVIEW_SAVED': {
      return {
        ...state,
        review: { ...action.review },
      }
    }

    default: {
      return state
    }
  }
}

export interface OptimisticTaskCommitParams {
  getState: () => WorkspaceDataState
  dispatch: (action: WorkspaceAction) => void
  id: string
  patch: TaskPatchPayload
  patchRequest: (id: string, patch: TaskPatchPayload) => Promise<PdcaTask>
  onToast: (message: string) => void
  successMessage?: string
}

export async function runOptimisticTaskPatchCommit({
  getState,
  dispatch,
  id,
  patch,
  patchRequest,
  onToast,
  successMessage = '已更新甘特图时段',
}: OptimisticTaskCommitParams): Promise<PdcaTask | null> {
  const existing = getState().tasks.find((item) => item.id === id)
  if (!existing) {
    onToast('未找到待更新的任务')
    return null
  }

  dispatch({
    type: 'TASK_OPTIMISTIC_PATCH',
    id,
    patch,
  })

  try {
    const savedTask = await patchRequest(id, patch)
    dispatch({
      type: 'TASK_COMMIT_SUCCESS',
      id,
      task: savedTask,
    })
    if (successMessage) {
      onToast(successMessage)
    }
    return savedTask
  } catch (err) {
    dispatch({
      type: 'TASK_ROLLBACK',
      id,
    })
    const message = err instanceof Error ? err.message : '更新任务失败，已回滚修改'
    onToast(message)
    return null
  }
}

export interface OptimisticHabitToggleParams {
  getState: () => WorkspaceDataState
  dispatch: (action: WorkspaceAction) => void
  habitId: string
  date: string
  putLogRequest: (habitId: string, date: string, entry: HabitLogEntry) => Promise<HabitLogEntry>
  onToast: (message: string) => void
}

export async function runOptimisticHabitToggle({
  getState,
  dispatch,
  habitId,
  date,
  putLogRequest,
  onToast,
}: OptimisticHabitToggleParams): Promise<boolean> {
  const habit = getState().habits.find((item) => item.id === habitId)
  if (!habit) {
    onToast('未找到对应的习惯项')
    return false
  }

  const previousEntry = habit.logs[date] ? { ...habit.logs[date] } : undefined
  const optimisticEntry = computeToggledHabitLog(habit, date)

  dispatch({
    type: 'HABIT_LOG_SET',
    habitId,
    date,
    entry: optimisticEntry,
  })

  try {
    const confirmedEntry = await putLogRequest(habitId, date, optimisticEntry)
    dispatch({
      type: 'HABIT_LOG_SET',
      habitId,
      date,
      entry: confirmedEntry,
    })
    return true
  } catch (err) {
    dispatch({
      type: 'HABIT_LOG_SET',
      habitId,
      date,
      entry: previousEntry,
    })
    const message = err instanceof Error ? err.message : '习惯打卡保存失败，已恢复原状态'
    onToast(message)
    return false
  }
}

export interface UseWorkspaceReturn {
  currentDate: string
  setCurrentDate: (date: string) => void
  activeTab: ActiveTab
  setActiveTab: (tab: ActiveTab) => void
  tasks: PdcaTask[]
  habits: PdcaHabit[]
  review: DailyReview
  loading: boolean
  toastMessage: string | null
  showToast: (message: string) => void
  reloadWorkspace: (targetDate?: string) => Promise<void>
  addTask: (input: AddTaskInput) => Promise<PdcaTask | null>
  updateTaskOptimistic: (id: string, patch: TaskPatchPayload) => void
  commitTaskPatch: (
    id: string,
    patch: TaskPatchPayload,
    successMessage?: string
  ) => Promise<PdcaTask | null>
  deleteTask: (id: string) => Promise<boolean>
  deferUnfinished: (date?: string) => Promise<number>
  addHabit: (
    nameOrInput: string | { name: string; targetMinutes: number },
    targetMinutes?: number
  ) => Promise<PdcaHabit | null>
  deleteHabit: (id: string) => Promise<boolean>
  toggleHabitLog: (habitId: string, date?: string) => Promise<boolean>
  saveReview: (reviewInput: DailyReview, date?: string) => Promise<boolean>
  exportJson: () => Promise<boolean>
  importJson: (source: BackupPayload | string | File) => Promise<boolean>
  resetDemoData: (date?: string) => Promise<boolean>
}

export function useWorkspace(initialDate?: string): UseWorkspaceReturn {
  const [currentDate, setCurrentDate] = useState<string>(() => initialDate ?? formatLocalDate())
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily')
  const [dataState, setDataState] = useState<WorkspaceDataState>(() =>
    createInitialWorkspaceState()
  )
  const [loading, setLoading] = useState<boolean>(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const stateRef = useRef<WorkspaceDataState>(dataState)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchSeqRef = useRef<number>(0)

  const dispatchSync = useCallback((action: WorkspaceAction) => {
    const next = workspaceReducer(stateRef.current, action)
    stateRef.current = next
    setDataState(next)
  }, [])

  const showToast = useCallback((message: string) => {
    setToastMessage(message)
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null)
      toastTimerRef.current = null
    }, TOAST_DURATION_MS)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const fetchWorkspaceForDate = useCallback(
    async (targetDate: string, signal?: AbortSignal) => {
      const seq = ++fetchSeqRef.current
      setLoading(true)
      try {
        const res = await fetch(`/api/workspace?date=${encodeURIComponent(targetDate)}`, {
          method: 'GET',
          cache: 'no-store',
          signal,
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '加载工作台数据失败', res.status))
        }
        if (!isWorkspacePayload(payload)) {
          throw new Error(`加载工作台数据失败（HTTP ${res.status}）`)
        }
        if (seq !== fetchSeqRef.current) {
          return
        }
        dispatchSync({
          type: 'WORKSPACE_LOADED',
          payload: {
            tasks: payload.tasks,
            habits: payload.habits,
            review: payload.review,
          },
        })
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return
        }
        if (seq === fetchSeqRef.current) {
          const message = err instanceof Error ? err.message : '加载工作台数据失败'
          showToast(message)
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false)
        }
      }
    },
    [dispatchSync, showToast]
  )

  useEffect(() => {
    const controller = new AbortController()
    void fetchWorkspaceForDate(currentDate, controller.signal)
    return () => {
      controller.abort()
    }
  }, [currentDate, fetchWorkspaceForDate])

  const reloadWorkspace = useCallback(
    async (targetDate?: string) => {
      await fetchWorkspaceForDate(targetDate ?? currentDate)
    },
    [currentDate, fetchWorkspaceForDate]
  )

  const addTask = useCallback(
    async (input: AddTaskInput): Promise<PdcaTask | null> => {
      const requestBody = {
        ...input,
        date: input.date ?? currentDate,
      }
      try {
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return null
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '创建任务失败', res.status))
        }
        if (!isRecord(payload) || !isPdcaTask(payload.task)) {
          throw new Error(`创建任务失败（HTTP ${res.status}）`)
        }
        const created = payload.task
        dispatchSync({ type: 'TASK_ADDED', task: created })
        showToast(
          created.isUnplanned
            ? '已记录到甘特图「计划外 Do」轨道'
            : '已添加到甘特图 Plan 轨道'
        )
        return created
      } catch (err) {
        showToast(err instanceof Error ? err.message : '创建任务失败')
        return null
      }
    },
    [currentDate, dispatchSync, showToast]
  )

  const updateTaskOptimistic = useCallback(
    (id: string, patch: TaskPatchPayload) => {
      dispatchSync({
        type: 'TASK_OPTIMISTIC_PATCH',
        id,
        patch,
      })
    },
    [dispatchSync]
  )

  const commitTaskPatch = useCallback(
    async (
      id: string,
      patch: TaskPatchPayload,
      successMessage?: string
    ): Promise<PdcaTask | null> => {
      return runOptimisticTaskPatchCommit({
        getState: () => stateRef.current,
        dispatch: dispatchSync,
        id,
        patch,
        successMessage,
        onToast: showToast,
        patchRequest: async (taskId, taskPatch) => {
          const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(taskPatch),
          })
          if (redirectToLoginIfUnauthorized(res.status)) {
            throw new Error('登录状态已过期，请重新登录')
          }
          const payload = await readJsonSafe(res)
          if (!res.ok) {
            throw new Error(extractErrorMessage(payload, '保存任务更新失败', res.status))
          }
          if (!isRecord(payload) || !isPdcaTask(payload.task)) {
            throw new Error(`保存任务更新失败（HTTP ${res.status}）`)
          }
          return payload.task
        },
      })
    },
    [dispatchSync, showToast]
  )

  const deleteTask = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return false
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '删除任务失败', res.status))
        }
        dispatchSync({ type: 'TASK_DELETED', id })
        showToast('已删除该计划项')
        return true
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除任务失败')
        return false
      }
    },
    [dispatchSync, showToast]
  )

  const deferUnfinished = useCallback(
    async (date?: string): Promise<number> => {
      const sourceDate = date ?? currentDate
      try {
        const res = await fetch('/api/tasks/defer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: sourceDate }),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return 0
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '顺延未完成任务失败', res.status))
        }
        if (!isDeferTasksResult(payload)) {
          throw new Error(`顺延未完成任务失败（HTTP ${res.status}）`)
        }
        const result = payload
        if (result.deferredCount === 0) {
          showToast('今日没有需要顺延的未完成任务')
          return 0
        }
        dispatchSync({
          type: 'TASKS_DEFERRED',
          deferredTaskIds: result.deferredTaskIds,
          createdTasks: result.createdTasks,
          windowStartDate: addDays(currentDate, -6),
          windowEndDate: currentDate,
        })
        showToast(`已将 ${result.deferredCount} 项任务顺延至 ${result.targetDate}`)
        return result.deferredCount
      } catch (err) {
        showToast(err instanceof Error ? err.message : '顺延未完成任务失败')
        return 0
      }
    },
    [currentDate, dispatchSync, showToast]
  )

  const addHabit = useCallback(
    async (
      nameOrInput: string | { name: string; targetMinutes: number },
      targetMinutesArg?: number
    ): Promise<PdcaHabit | null> => {
      const name =
        typeof nameOrInput === 'string' ? nameOrInput.trim() : nameOrInput.name.trim()
      const targetMinutes =
        typeof nameOrInput === 'string'
          ? (targetMinutesArg ?? 30)
          : nameOrInput.targetMinutes

      if (!name) {
        showToast('请输入习惯名称')
        return null
      }

      try {
        const res = await fetch('/api/habits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, targetMinutes }),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return null
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '添加习惯失败', res.status))
        }
        if (!isRecord(payload) || !isPdcaHabit(payload.habit)) {
          throw new Error(`添加习惯失败（HTTP ${res.status}）`)
        }
        const created = payload.habit
        dispatchSync({ type: 'HABIT_ADDED', habit: created })
        showToast('已添加新习惯')
        return created
      } catch (err) {
        showToast(err instanceof Error ? err.message : '添加习惯失败')
        return null
      }
    },
    [dispatchSync, showToast]
  )

  const deleteHabit = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/habits/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return false
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '删除习惯失败', res.status))
        }
        dispatchSync({ type: 'HABIT_DELETED', id })
        showToast('已删除习惯项')
        return true
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除习惯失败')
        return false
      }
    },
    [dispatchSync, showToast]
  )

  const toggleHabitLog = useCallback(
    async (habitId: string, date?: string): Promise<boolean> => {
      const targetDate = date ?? currentDate
      return runOptimisticHabitToggle({
        getState: () => stateRef.current,
        dispatch: dispatchSync,
        habitId,
        date: targetDate,
        onToast: showToast,
        putLogRequest: async (id, logDate, entry) => {
          const res = await fetch(
            `/api/habits/${encodeURIComponent(id)}/logs/${encodeURIComponent(logDate)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(entry),
            }
          )
          if (redirectToLoginIfUnauthorized(res.status)) {
            throw new Error('登录状态已过期，请重新登录')
          }
          const payload = await readJsonSafe(res)
          if (!res.ok) {
            throw new Error(extractErrorMessage(payload, '打卡同步失败', res.status))
          }
          if (!isRecord(payload) || !isHabitLogEntry(payload.log)) {
            throw new Error(`打卡同步失败（HTTP ${res.status}）`)
          }
          return payload.log
        },
      })
    },
    [currentDate, dispatchSync, showToast]
  )

  const saveReview = useCallback(
    async (reviewInput: DailyReview, date?: string): Promise<boolean> => {
      const targetDate = date ?? currentDate
      try {
        const res = await fetch(`/api/reviews/${encodeURIComponent(targetDate)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reviewInput),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return false
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '保存复盘记录失败', res.status))
        }
        if (!isRecord(payload) || !isDailyReview(payload.review)) {
          throw new Error(`保存复盘记录失败（HTTP ${res.status}）`)
        }
        const saved = payload.review
        if (targetDate === currentDate) {
          dispatchSync({ type: 'REVIEW_SAVED', review: saved })
        }
        showToast(`已保存 ${targetDate} 的复盘记录`)
        return true
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存复盘记录失败')
        return false
      }
    },
    [currentDate, dispatchSync, showToast]
  )

  const exportJson = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/backup/export', {
        method: 'GET',
        cache: 'no-store',
      })
      if (redirectToLoginIfUnauthorized(res.status)) {
        return false
      }
      const payload = await readJsonSafe(res)
      if (!res.ok) {
        throw new Error(extractErrorMessage(payload, '导出备份数据失败', res.status))
      }
      if (payload === null) {
        throw new Error(`导出备份数据失败（HTTP ${res.status}）`)
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `pdca_backup_${currentDate}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      showToast('已导出 JSON 备份文件')
      return true
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出备份数据失败')
      return false
    }
  }, [currentDate, showToast])

  const importJson = useCallback(
    async (source: BackupPayload | string | File): Promise<boolean> => {
      try {
        let parsedBody: unknown
        if (typeof File !== 'undefined' && source instanceof File) {
          const text = await source.text()
          try {
            parsedBody = JSON.parse(text)
          } catch {
            showToast('解析 JSON 文件失败')
            return false
          }
        } else if (typeof source === 'string') {
          try {
            parsedBody = JSON.parse(source)
          } catch {
            showToast('解析 JSON 文件失败')
            return false
          }
        } else {
          parsedBody = source
        }

        const res = await fetch('/api/backup/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsedBody),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return false
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, 'JSON 格式不符合 PDCA 数据结构', res.status))
        }
        await fetchWorkspaceForDate(currentDate)
        showToast('数据导入成功')
        return true
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导入备份数据失败')
        return false
      }
    },
    [currentDate, fetchWorkspaceForDate, showToast]
  )

  const resetDemoData = useCallback(
    async (date?: string): Promise<boolean> => {
      const targetDate = date ?? currentDate
      try {
        const res = await fetch('/api/backup/seed-demo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: targetDate }),
        })
        if (redirectToLoginIfUnauthorized(res.status)) {
          return false
        }
        const payload = await readJsonSafe(res)
        if (!res.ok) {
          throw new Error(extractErrorMessage(payload, '恢复示例数据失败', res.status))
        }
        if (targetDate !== currentDate) {
          setCurrentDate(targetDate)
        }
        await fetchWorkspaceForDate(targetDate)
        showToast('已恢复默认示例数据')
        return true
      } catch (err) {
        showToast(err instanceof Error ? err.message : '恢复示例数据失败')
        return false
      }
    },
    [currentDate, fetchWorkspaceForDate, showToast]
  )

  return {
    currentDate,
    setCurrentDate,
    activeTab,
    setActiveTab,
    tasks: dataState.tasks,
    habits: dataState.habits,
    review: dataState.review,
    loading,
    toastMessage,
    showToast,
    reloadWorkspace,
    addTask,
    updateTaskOptimistic,
    commitTaskPatch,
    deleteTask,
    deferUnfinished,
    addHabit,
    deleteHabit,
    toggleHabitLog,
    saveReview,
    exportJson,
    importJson,
    resetDemoData,
  }
}
