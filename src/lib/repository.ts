import { randomUUID } from 'node:crypto'
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm'
import { getDb, type AppDatabase } from '@/db'
import {
  habitLogsTable,
  habitsTable,
  reviewsTable,
  tasksTable,
  type HabitLogRow,
  type HabitRow,
  type NewHabitLogRow,
  type NewHabitRow,
  type NewReviewRow,
  type NewTaskRow,
  type TaskRow,
} from '@/db/schema'
import { TOTAL_DAY_MINS, addDays } from '@/lib/date'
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

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export interface CreateTaskInput {
  date: string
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

export interface UpdateTaskPatch {
  date?: string
  category?: TaskCategory
  isUnplanned?: boolean
  title?: string
  planStart?: string
  planMinutes?: number
  actualStart?: string
  actualMinutes?: number
  status?: TaskStatus
  planNote?: string
  actualNote?: string
  checkReason?: string
}

export interface CreateHabitInput {
  name: string
  targetMinutes: number
}

export interface DeferTasksResult {
  deferredCount: number
  targetDate: string
  deferredTaskIds: string[]
  createdTasks: PdcaTask[]
}

export interface PdcaRepository {
  getWorkspace(username: string, date: string): Promise<WorkspacePayload>
  createTask(username: string, input: CreateTaskInput): Promise<PdcaTask>
  updateTask(username: string, id: string, patch: UpdateTaskPatch): Promise<PdcaTask | null>
  deleteTask(username: string, id: string): Promise<boolean>
  deferUnfinishedTasks(username: string, date: string): Promise<DeferTasksResult>
  createHabit(username: string, input: CreateHabitInput): Promise<PdcaHabit>
  deleteHabit(username: string, id: string): Promise<boolean>
  upsertHabitLog(
    username: string,
    habitId: string,
    date: string,
    entry: HabitLogEntry
  ): Promise<HabitLogEntry | null>
  upsertReview(username: string, date: string, review: DailyReview): Promise<DailyReview>
  exportBackup(username: string): Promise<BackupPayload>
  replaceWithBackup(username: string, payload: BackupPayload): Promise<void>
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getScopedPrefix(username: string): string {
  const trimmed = username.trim()
  if (!trimmed) {
    throw new ValidationError('用户名不能为空')
  }
  return trimmed.length > 27 ? trimmed.slice(0, 27) : trimmed
}

function generateScopedId(username: string): string {
  return `${getScopedPrefix(username)}_${randomUUID()}`
}

function ensureScopedId(username: string, candidateId: string, seenIds: Set<string>): string {
  const prefix = `${getScopedPrefix(username)}_`
  if (
    candidateId &&
    candidateId.startsWith(prefix) &&
    candidateId.length <= 64 &&
    !seenIds.has(candidateId)
  ) {
    seenIds.add(candidateId)
    return candidateId
  }
  const freshId = generateScopedId(username)
  seenIds.add(freshId)
  return freshId
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    return false
  }
  const [y, m, d] = value.split('-').map(Number)
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false
  }
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() + 1 === m && dt.getDate() === d
}

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || TIME_PATTERN.test(value))
}

export function isValidTaskCategory(value: unknown): value is TaskCategory {
  return value === 'work' || value === 'habit'
}

export function isValidTaskStatus(value: unknown): value is TaskStatus {
  return (
    value === 'planned' ||
    value === 'in_progress' ||
    value === 'done' ||
    value === 'deferred'
  )
}

export function isValidMinutes(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= TOTAL_DAY_MINS
  )
}

function assertDateString(value: unknown, fieldName: string): string {
  if (!isValidDateString(value)) {
    throw new ValidationError(`字段 "${fieldName}" 必须为合法的 YYYY-MM-DD 日期`)
  }
  return value
}

function assertTimeString(value: unknown, fieldName: string): string {
  if (!isValidTimeString(value)) {
    throw new ValidationError(`字段 "${fieldName}" 必须为空字符串或 HH:mm 时间格式`)
  }
  return value
}

function assertTaskCategory(value: unknown, fieldName: string): TaskCategory {
  if (!isValidTaskCategory(value)) {
    throw new ValidationError(`字段 "${fieldName}" 必须为 'work' 或 'habit'`)
  }
  return value
}

function assertTaskStatus(value: unknown, fieldName: string): TaskStatus {
  if (!isValidTaskStatus(value)) {
    throw new ValidationError(
      `字段 "${fieldName}" 必须为 'planned' | 'in_progress' | 'done' | 'deferred'`
    )
  }
  return value
}

function assertMinutes(value: unknown, fieldName: string): number {
  if (!isValidMinutes(value)) {
    throw new ValidationError(`字段 "${fieldName}" 必须为 0 到 ${TOTAL_DAY_MINS} 之间的整数分钟数`)
  }
  return value
}

function assertBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ValidationError(`字段 "${fieldName}" 必须为布尔值`)
  }
  return value
}

function assertString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`字段 "${fieldName}" 必须为字符串`)
  }
  return value
}

function assertTitle(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`字段 "${fieldName}" 必须为非空字符串`)
  }
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 255) {
    throw new ValidationError(`字段 "${fieldName}" 长度必须在 1 到 255 字符之间`)
  }
  return trimmed
}

export function parseCreateTaskInput(raw: unknown): Required<CreateTaskInput> {
  if (!isRecord(raw)) {
    throw new ValidationError('请求体必须为 JSON 对象')
  }
  const date = assertDateString(raw.date, 'date')
  const category = assertTaskCategory(raw.category, 'category')
  const isUnplanned =
    raw.isUnplanned === undefined ? false : assertBoolean(raw.isUnplanned, 'isUnplanned')
  const title = assertTitle(raw.title, 'title')
  const planStart =
    raw.planStart === undefined ? '' : assertTimeString(raw.planStart, 'planStart')
  const planMinutes =
    raw.planMinutes === undefined ? 0 : assertMinutes(raw.planMinutes, 'planMinutes')
  const actualStart =
    raw.actualStart === undefined ? '' : assertTimeString(raw.actualStart, 'actualStart')
  const actualMinutes =
    raw.actualMinutes === undefined ? 0 : assertMinutes(raw.actualMinutes, 'actualMinutes')
  const status =
    raw.status === undefined
      ? isUnplanned
        ? 'done'
        : 'planned'
      : assertTaskStatus(raw.status, 'status')
  const planNote = raw.planNote === undefined ? '' : assertString(raw.planNote, 'planNote')
  const actualNote =
    raw.actualNote === undefined ? '' : assertString(raw.actualNote, 'actualNote')
  const checkReason =
    raw.checkReason === undefined ? '' : assertString(raw.checkReason, 'checkReason')

  return {
    date,
    category,
    isUnplanned,
    title,
    planStart,
    planMinutes,
    actualStart,
    actualMinutes,
    status,
    planNote,
    actualNote,
    checkReason,
  }
}

export function parseUpdateTaskPatch(raw: unknown): UpdateTaskPatch {
  if (!isRecord(raw)) {
    throw new ValidationError('请求体必须为 JSON 对象')
  }

  const patch: UpdateTaskPatch = {}
  let fieldCount = 0

  if (raw.date !== undefined) {
    patch.date = assertDateString(raw.date, 'date')
    fieldCount += 1
  }
  if (raw.category !== undefined) {
    patch.category = assertTaskCategory(raw.category, 'category')
    fieldCount += 1
  }
  if (raw.isUnplanned !== undefined) {
    patch.isUnplanned = assertBoolean(raw.isUnplanned, 'isUnplanned')
    fieldCount += 1
  }
  if (raw.title !== undefined) {
    patch.title = assertTitle(raw.title, 'title')
    fieldCount += 1
  }
  if (raw.planStart !== undefined) {
    patch.planStart = assertTimeString(raw.planStart, 'planStart')
    fieldCount += 1
  }
  if (raw.planMinutes !== undefined) {
    patch.planMinutes = assertMinutes(raw.planMinutes, 'planMinutes')
    fieldCount += 1
  }
  if (raw.actualStart !== undefined) {
    patch.actualStart = assertTimeString(raw.actualStart, 'actualStart')
    fieldCount += 1
  }
  if (raw.actualMinutes !== undefined) {
    patch.actualMinutes = assertMinutes(raw.actualMinutes, 'actualMinutes')
    fieldCount += 1
  }
  if (raw.status !== undefined) {
    patch.status = assertTaskStatus(raw.status, 'status')
    fieldCount += 1
  }
  if (raw.planNote !== undefined) {
    patch.planNote = assertString(raw.planNote, 'planNote')
    fieldCount += 1
  }
  if (raw.actualNote !== undefined) {
    patch.actualNote = assertString(raw.actualNote, 'actualNote')
    fieldCount += 1
  }
  if (raw.checkReason !== undefined) {
    patch.checkReason = assertString(raw.checkReason, 'checkReason')
    fieldCount += 1
  }

  if (fieldCount === 0) {
    throw new ValidationError('更新补丁至少需要包含一个有效字段')
  }

  return patch
}

export function parseCreateHabitInput(raw: unknown): CreateHabitInput {
  if (!isRecord(raw)) {
    throw new ValidationError('请求体必须为 JSON 对象')
  }
  const name = assertTitle(raw.name, 'name')
  const targetMinutes =
    raw.targetMinutes === undefined ? 30 : assertMinutes(raw.targetMinutes, 'targetMinutes')
  return { name, targetMinutes }
}

export function parseHabitLogInput(raw: unknown): HabitLogEntry {
  if (!isRecord(raw)) {
    throw new ValidationError('请求体必须为 JSON 对象')
  }
  const done = assertBoolean(raw.done, 'done')
  const actualMinutes = assertMinutes(raw.actualMinutes, 'actualMinutes')
  return { done, actualMinutes }
}

export function parseDailyReviewInput(raw: unknown): DailyReview {
  if (!isRecord(raw)) {
    throw new ValidationError('请求体必须为 JSON 对象')
  }
  const wins = raw.wins === undefined ? '' : assertString(raw.wins, 'wins')
  const blockers = raw.blockers === undefined ? '' : assertString(raw.blockers, 'blockers')
  const actNext = raw.actNext === undefined ? '' : assertString(raw.actNext, 'actNext')
  return { wins, blockers, actNext }
}

export function normalizeAndScopeBackup(username: string, raw: unknown): BackupPayload {
  // Fail fast on an empty username before generating any scoped primary keys
  getScopedPrefix(username)

  if (!isRecord(raw)) {
    throw new ValidationError('备份数据必须为 JSON 对象')
  }
  if (!Array.isArray(raw.tasks)) {
    throw new ValidationError('备份数据缺少合法的 tasks 数组')
  }
  if (!Array.isArray(raw.habits)) {
    throw new ValidationError('备份数据缺少合法的 habits 数组')
  }
  if (raw.reviews !== undefined && raw.reviews !== null && !isRecord(raw.reviews)) {
    throw new ValidationError('备份数据中的 reviews 必须为对象映射')
  }

  const normalizedTasks: PdcaTask[] = raw.tasks.map((item, idx) => {
    if (!isRecord(item)) {
      throw new ValidationError(`tasks[${idx}] 必须为对象`)
    }
    const date = assertDateString(item.date, `tasks[${idx}].date`)
    const category = assertTaskCategory(item.category, `tasks[${idx}].category`)
    const isUnplanned =
      item.isUnplanned === undefined || item.isUnplanned === null
        ? false
        : assertBoolean(item.isUnplanned, `tasks[${idx}].isUnplanned`)
    const title = assertTitle(item.title, `tasks[${idx}].title`)
    const planStart =
      item.planStart === undefined || item.planStart === null
        ? ''
        : assertTimeString(item.planStart, `tasks[${idx}].planStart`)
    const planMinutes =
      item.planMinutes === undefined || item.planMinutes === null
        ? 0
        : assertMinutes(item.planMinutes, `tasks[${idx}].planMinutes`)
    const actualStart =
      item.actualStart === undefined || item.actualStart === null
        ? ''
        : assertTimeString(item.actualStart, `tasks[${idx}].actualStart`)
    const actualMinutes =
      item.actualMinutes === undefined || item.actualMinutes === null
        ? 0
        : assertMinutes(item.actualMinutes, `tasks[${idx}].actualMinutes`)
    const status =
      item.status === undefined || item.status === null
        ? isUnplanned
          ? 'done'
          : 'planned'
        : assertTaskStatus(item.status, `tasks[${idx}].status`)
    const planNote =
      item.planNote === undefined || item.planNote === null
        ? ''
        : assertString(item.planNote, `tasks[${idx}].planNote`)
    const actualNote =
      item.actualNote === undefined || item.actualNote === null
        ? ''
        : assertString(item.actualNote, `tasks[${idx}].actualNote`)
    const checkReason =
      item.checkReason === undefined || item.checkReason === null
        ? ''
        : assertString(item.checkReason, `tasks[${idx}].checkReason`)

    return {
      id: generateScopedId(username),
      date,
      category,
      isUnplanned,
      title,
      planStart,
      planMinutes,
      actualStart,
      actualMinutes,
      status,
      planNote,
      actualNote,
      checkReason,
    }
  })

  const normalizedHabits: PdcaHabit[] = raw.habits.map((item, idx) => {
    if (!isRecord(item)) {
      throw new ValidationError(`habits[${idx}] 必须为对象`)
    }
    const name = assertTitle(item.name, `habits[${idx}].name`)
    const targetMinutes =
      item.targetMinutes === undefined || item.targetMinutes === null
        ? 30
        : assertMinutes(item.targetMinutes, `habits[${idx}].targetMinutes`)

    const logs: Record<string, HabitLogEntry> = {}
    if (item.logs !== undefined && item.logs !== null) {
      if (!isRecord(item.logs)) {
        throw new ValidationError(`habits[${idx}].logs 必须为日期映射对象`)
      }
      for (const [logDate, rawEntry] of Object.entries(item.logs)) {
        assertDateString(logDate, `habits[${idx}].logs["${logDate}"]`)
        if (!isRecord(rawEntry)) {
          throw new ValidationError(`habits[${idx}].logs["${logDate}"] 必须为对象`)
        }
        const done = assertBoolean(rawEntry.done, `habits[${idx}].logs["${logDate}"].done`)
        const actualMinutes =
          rawEntry.actualMinutes === undefined || rawEntry.actualMinutes === null
            ? 0
            : assertMinutes(
                rawEntry.actualMinutes,
                `habits[${idx}].logs["${logDate}"].actualMinutes`
              )
        logs[logDate] = { done, actualMinutes }
      }
    }

    return {
      id: generateScopedId(username),
      name,
      targetMinutes,
      logs,
    }
  })

  const normalizedReviews: Record<string, DailyReview> = {}
  if (isRecord(raw.reviews)) {
    for (const [revDate, rawRev] of Object.entries(raw.reviews)) {
      assertDateString(revDate, `reviews["${revDate}"]`)
      if (!isRecord(rawRev)) {
        throw new ValidationError(`reviews["${revDate}"] 必须为对象`)
      }
      const wins =
        rawRev.wins === undefined || rawRev.wins === null
          ? ''
          : assertString(rawRev.wins, `reviews["${revDate}"].wins`)
      const blockers =
        rawRev.blockers === undefined || rawRev.blockers === null
          ? ''
          : assertString(rawRev.blockers, `reviews["${revDate}"].blockers`)
      const actNext =
        rawRev.actNext === undefined || rawRev.actNext === null
          ? ''
          : assertString(rawRev.actNext, `reviews["${revDate}"].actNext`)
      normalizedReviews[revDate] = { wins, blockers, actNext }
    }
  }

  return {
    tasks: normalizedTasks,
    habits: normalizedHabits,
    reviews: normalizedReviews,
  }
}

function mapTaskRow(row: TaskRow): PdcaTask {
  return {
    id: row.id,
    date: row.date.trim(),
    category: row.category,
    isUnplanned: row.isUnplanned,
    title: row.title,
    planStart: row.planStart,
    planMinutes: row.planMinutes,
    actualStart: row.actualStart,
    actualMinutes: row.actualMinutes,
    status: row.status,
    planNote: row.planNote,
    actualNote: row.actualNote,
    checkReason: row.checkReason,
  }
}

function assembleHabitsWithLogs(habitRows: HabitRow[], logRows: HabitLogRow[]): PdcaHabit[] {
  const logsByHabitId = new Map<string, Record<string, HabitLogEntry>>()
  for (const log of logRows) {
    let record = logsByHabitId.get(log.habitId)
    if (!record) {
      record = {}
      logsByHabitId.set(log.habitId, record)
    }
    record[log.date.trim()] = {
      done: log.done,
      actualMinutes: log.actualMinutes,
    }
  }

  return habitRows.map((habit) => ({
    id: habit.id,
    name: habit.name,
    targetMinutes: habit.targetMinutes,
    logs: logsByHabitId.get(habit.id) ?? {},
  }))
}

function buildDeferredPlanNote(sourceDate: string, existingPlanNote: string): string {
  const tag = `[顺延自 ${sourceDate}]`
  return existingPlanNote ? `${tag} ${existingPlanNote}` : tag
}

export function createPgRepository(db?: ReturnType<typeof getDb>): PdcaRepository {
  const resolveDb = (): AppDatabase => db ?? getDb()

  return {
    async getWorkspace(username: string, date: string): Promise<WorkspacePayload> {
      assertDateString(date, 'date')
      const activeDb = resolveDb()
      const taskStartDate = addDays(date, -6)
      const logStartDate = addDays(date, -35)

      const [taskRows, habitRows, logRows, reviewRows] = await Promise.all([
        activeDb
          .select()
          .from(tasksTable)
          .where(
            and(
              eq(tasksTable.username, username),
              gte(tasksTable.date, taskStartDate),
              lte(tasksTable.date, date)
            )
          )
          .orderBy(asc(tasksTable.date), asc(tasksTable.createdAt), asc(tasksTable.id)),
        activeDb
          .select()
          .from(habitsTable)
          .where(eq(habitsTable.username, username))
          .orderBy(asc(habitsTable.sortOrder), asc(habitsTable.createdAt), asc(habitsTable.id)),
        activeDb
          .select()
          .from(habitLogsTable)
          .where(
            and(
              eq(habitLogsTable.username, username),
              gte(habitLogsTable.date, logStartDate),
              lte(habitLogsTable.date, date)
            )
          )
          .orderBy(asc(habitLogsTable.date), asc(habitLogsTable.id)),
        activeDb
          .select()
          .from(reviewsTable)
          .where(and(eq(reviewsTable.username, username), eq(reviewsTable.date, date)))
          .limit(1),
      ])

      const reviewRow = reviewRows[0]
      const review: DailyReview = reviewRow
        ? {
            wins: reviewRow.wins,
            blockers: reviewRow.blockers,
            actNext: reviewRow.actNext,
          }
        : { wins: '', blockers: '', actNext: '' }

      return {
        date,
        tasks: taskRows.map(mapTaskRow),
        habits: assembleHabitsWithLogs(habitRows, logRows),
        review,
      }
    },

    async createTask(username: string, input: CreateTaskInput): Promise<PdcaTask> {
      const normalized = parseCreateTaskInput(input)
      const activeDb = resolveDb()
      const now = new Date()
      const newRow: NewTaskRow = {
        id: generateScopedId(username),
        username,
        date: normalized.date,
        category: normalized.category,
        isUnplanned: normalized.isUnplanned,
        title: normalized.title,
        planStart: normalized.planStart,
        planMinutes: normalized.planMinutes,
        actualStart: normalized.actualStart,
        actualMinutes: normalized.actualMinutes,
        status: normalized.status,
        planNote: normalized.planNote,
        actualNote: normalized.actualNote,
        checkReason: normalized.checkReason,
        createdAt: now,
        updatedAt: now,
      }

      const [inserted] = await activeDb.insert(tasksTable).values(newRow).returning()
      if (!inserted) {
        throw new Error('创建任务失败')
      }
      return mapTaskRow(inserted)
    },

    async updateTask(
      username: string,
      id: string,
      patch: UpdateTaskPatch
    ): Promise<PdcaTask | null> {
      const normalizedPatch = parseUpdateTaskPatch(patch)
      const activeDb = resolveDb()

      const updateValues: Partial<NewTaskRow> = {
        updatedAt: new Date(),
      }
      if (normalizedPatch.date !== undefined) updateValues.date = normalizedPatch.date
      if (normalizedPatch.category !== undefined) updateValues.category = normalizedPatch.category
      if (normalizedPatch.isUnplanned !== undefined) {
        updateValues.isUnplanned = normalizedPatch.isUnplanned
      }
      if (normalizedPatch.title !== undefined) updateValues.title = normalizedPatch.title
      if (normalizedPatch.planStart !== undefined) {
        updateValues.planStart = normalizedPatch.planStart
      }
      if (normalizedPatch.planMinutes !== undefined) {
        updateValues.planMinutes = normalizedPatch.planMinutes
      }
      if (normalizedPatch.actualStart !== undefined) {
        updateValues.actualStart = normalizedPatch.actualStart
      }
      if (normalizedPatch.actualMinutes !== undefined) {
        updateValues.actualMinutes = normalizedPatch.actualMinutes
      }
      if (normalizedPatch.status !== undefined) updateValues.status = normalizedPatch.status
      if (normalizedPatch.planNote !== undefined) updateValues.planNote = normalizedPatch.planNote
      if (normalizedPatch.actualNote !== undefined) {
        updateValues.actualNote = normalizedPatch.actualNote
      }
      if (normalizedPatch.checkReason !== undefined) {
        updateValues.checkReason = normalizedPatch.checkReason
      }

      const updatedRows = await activeDb
        .update(tasksTable)
        .set(updateValues)
        .where(and(eq(tasksTable.id, id), eq(tasksTable.username, username)))
        .returning()

      const updated = updatedRows[0]
      return updated ? mapTaskRow(updated) : null
    },

    async deleteTask(username: string, id: string): Promise<boolean> {
      const activeDb = resolveDb()
      const deletedRows = await activeDb
        .delete(tasksTable)
        .where(and(eq(tasksTable.id, id), eq(tasksTable.username, username)))
        .returning({ id: tasksTable.id })
      return deletedRows.length > 0
    },

    async deferUnfinishedTasks(username: string, date: string): Promise<DeferTasksResult> {
      assertDateString(date, 'date')
      const targetDate = addDays(date, 1)
      const activeDb = resolveDb()

      return activeDb.transaction(async (tx) => {
        const unfinishedRows = await tx
          .select()
          .from(tasksTable)
          .where(
            and(
              eq(tasksTable.username, username),
              eq(tasksTable.date, date),
              inArray(tasksTable.status, ['planned', 'in_progress'])
            )
          )
          .orderBy(asc(tasksTable.createdAt), asc(tasksTable.id))

        if (unfinishedRows.length === 0) {
          return {
            deferredCount: 0,
            targetDate,
            deferredTaskIds: [],
            createdTasks: [],
          }
        }

        const deferredTaskIds = unfinishedRows.map((row) => row.id)
        const now = new Date()

        await tx
          .update(tasksTable)
          .set({ status: 'deferred', updatedAt: now })
          .where(and(eq(tasksTable.username, username), inArray(tasksTable.id, deferredTaskIds)))

        const newRows: NewTaskRow[] = unfinishedRows.map((row) => ({
          id: generateScopedId(username),
          username,
          date: targetDate,
          category: row.category,
          isUnplanned: false,
          title: row.title,
          planStart: row.planStart || '09:30',
          planMinutes: row.planMinutes > 0 ? row.planMinutes : 30,
          actualStart: '',
          actualMinutes: 0,
          status: 'planned',
          planNote: buildDeferredPlanNote(date, row.planNote),
          actualNote: '',
          checkReason: '',
          createdAt: now,
          updatedAt: now,
        }))

        const insertedRows = await tx.insert(tasksTable).values(newRows).returning()
        const createdTasks = insertedRows.map(mapTaskRow)

        return {
          deferredCount: createdTasks.length,
          targetDate,
          deferredTaskIds,
          createdTasks,
        }
      })
    },

    async createHabit(username: string, input: CreateHabitInput): Promise<PdcaHabit> {
      const normalized = parseCreateHabitInput(input)
      const activeDb = resolveDb()

      const existing = await activeDb
        .select({ sortOrder: habitsTable.sortOrder })
        .from(habitsTable)
        .where(eq(habitsTable.username, username))

      const nextSortOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
      const newHabit: NewHabitRow = {
        id: generateScopedId(username),
        username,
        name: normalized.name,
        targetMinutes: normalized.targetMinutes,
        sortOrder: nextSortOrder,
        createdAt: new Date(),
      }

      const [inserted] = await activeDb.insert(habitsTable).values(newHabit).returning()
      if (!inserted) {
        throw new Error('创建习惯失败')
      }

      return {
        id: inserted.id,
        name: inserted.name,
        targetMinutes: inserted.targetMinutes,
        logs: {},
      }
    },

    async deleteHabit(username: string, id: string): Promise<boolean> {
      const activeDb = resolveDb()
      const deletedRows = await activeDb
        .delete(habitsTable)
        .where(and(eq(habitsTable.id, id), eq(habitsTable.username, username)))
        .returning({ id: habitsTable.id })
      return deletedRows.length > 0
    },

    async upsertHabitLog(
      username: string,
      habitId: string,
      date: string,
      entry: HabitLogEntry
    ): Promise<HabitLogEntry | null> {
      assertDateString(date, 'date')
      const normalizedEntry = parseHabitLogInput(entry)
      const activeDb = resolveDb()

      return activeDb.transaction(async (tx) => {
        const ownedHabits = await tx
          .select({ id: habitsTable.id })
          .from(habitsTable)
          .where(and(eq(habitsTable.id, habitId), eq(habitsTable.username, username)))
          .limit(1)

        if (ownedHabits.length === 0) {
          return null
        }

        const now = new Date()
        const [upserted] = await tx
          .insert(habitLogsTable)
          .values({
            id: generateScopedId(username),
            username,
            habitId,
            date,
            done: normalizedEntry.done,
            actualMinutes: normalizedEntry.actualMinutes,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [habitLogsTable.habitId, habitLogsTable.date],
            set: {
              done: normalizedEntry.done,
              actualMinutes: normalizedEntry.actualMinutes,
              updatedAt: now,
            },
          })
          .returning()

        if (!upserted) {
          return {
            done: normalizedEntry.done,
            actualMinutes: normalizedEntry.actualMinutes,
          }
        }

        return {
          done: upserted.done,
          actualMinutes: upserted.actualMinutes,
        }
      })
    },

    async upsertReview(
      username: string,
      date: string,
      review: DailyReview
    ): Promise<DailyReview> {
      assertDateString(date, 'date')
      const normalizedReview = parseDailyReviewInput(review)
      const activeDb = resolveDb()
      const now = new Date()

      const [upserted] = await activeDb
        .insert(reviewsTable)
        .values({
          id: generateScopedId(username),
          username,
          date,
          wins: normalizedReview.wins,
          blockers: normalizedReview.blockers,
          actNext: normalizedReview.actNext,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [reviewsTable.username, reviewsTable.date],
          set: {
            wins: normalizedReview.wins,
            blockers: normalizedReview.blockers,
            actNext: normalizedReview.actNext,
            updatedAt: now,
          },
        })
        .returning()

      if (!upserted) {
        return normalizedReview
      }

      return {
        wins: upserted.wins,
        blockers: upserted.blockers,
        actNext: upserted.actNext,
      }
    },

    async exportBackup(username: string): Promise<BackupPayload> {
      const activeDb = resolveDb()
      const [taskRows, habitRows, logRows, reviewRows] = await Promise.all([
        activeDb
          .select()
          .from(tasksTable)
          .where(eq(tasksTable.username, username))
          .orderBy(asc(tasksTable.date), asc(tasksTable.createdAt), asc(tasksTable.id)),
        activeDb
          .select()
          .from(habitsTable)
          .where(eq(habitsTable.username, username))
          .orderBy(asc(habitsTable.sortOrder), asc(habitsTable.createdAt), asc(habitsTable.id)),
        activeDb
          .select()
          .from(habitLogsTable)
          .where(eq(habitLogsTable.username, username))
          .orderBy(asc(habitLogsTable.date), asc(habitLogsTable.id)),
        activeDb
          .select()
          .from(reviewsTable)
          .where(eq(reviewsTable.username, username))
          .orderBy(asc(reviewsTable.date)),
      ])

      const reviews: Record<string, DailyReview> = {}
      for (const row of reviewRows) {
        reviews[row.date.trim()] = {
          wins: row.wins,
          blockers: row.blockers,
          actNext: row.actNext,
        }
      }

      return {
        tasks: taskRows.map(mapTaskRow),
        habits: assembleHabitsWithLogs(habitRows, logRows),
        reviews,
      }
    },

    async replaceWithBackup(username: string, payload: BackupPayload): Promise<void> {
      const activeDb = resolveDb()
      const now = new Date()

      const seenTaskIds = new Set<string>()
      const taskValues: NewTaskRow[] = payload.tasks.map((task) => ({
        id: ensureScopedId(username, task.id, seenTaskIds),
        username,
        date: assertDateString(task.date, 'task.date'),
        category: assertTaskCategory(task.category, 'task.category'),
        isUnplanned: Boolean(task.isUnplanned),
        title: assertTitle(task.title, 'task.title'),
        planStart: assertTimeString(task.planStart ?? '', 'task.planStart'),
        planMinutes: assertMinutes(task.planMinutes ?? 0, 'task.planMinutes'),
        actualStart: assertTimeString(task.actualStart ?? '', 'task.actualStart'),
        actualMinutes: assertMinutes(task.actualMinutes ?? 0, 'task.actualMinutes'),
        status: assertTaskStatus(task.status, 'task.status'),
        planNote: assertString(task.planNote ?? '', 'task.planNote'),
        actualNote: assertString(task.actualNote ?? '', 'task.actualNote'),
        checkReason: assertString(task.checkReason ?? '', 'task.checkReason'),
        createdAt: now,
        updatedAt: now,
      }))

      const seenHabitIds = new Set<string>()
      const habitValues: NewHabitRow[] = []
      const logValues: NewHabitLogRow[] = []

      payload.habits.forEach((habit, index) => {
        const scopedHabitId = ensureScopedId(username, habit.id, seenHabitIds)
        habitValues.push({
          id: scopedHabitId,
          username,
          name: assertTitle(habit.name, 'habit.name'),
          targetMinutes: assertMinutes(habit.targetMinutes, 'habit.targetMinutes'),
          sortOrder: index,
          createdAt: now,
        })

        for (const [logDate, entry] of Object.entries(habit.logs ?? {})) {
          assertDateString(logDate, 'habit.logs.date')
          const validatedEntry = parseHabitLogInput(entry)
          logValues.push({
            id: generateScopedId(username),
            username,
            habitId: scopedHabitId,
            date: logDate,
            done: validatedEntry.done,
            actualMinutes: validatedEntry.actualMinutes,
            updatedAt: now,
          })
        }
      })

      const reviewValues: NewReviewRow[] = Object.entries(payload.reviews ?? {}).map(
        ([revDate, rev]) => {
          assertDateString(revDate, 'reviews.date')
          const validatedReview = parseDailyReviewInput(rev)
          return {
            id: generateScopedId(username),
            username,
            date: revDate,
            wins: validatedReview.wins,
            blockers: validatedReview.blockers,
            actNext: validatedReview.actNext,
            updatedAt: now,
          }
        }
      )

      await activeDb.transaction(async (tx) => {
        await tx.delete(habitLogsTable).where(eq(habitLogsTable.username, username))
        await tx.delete(habitsTable).where(eq(habitsTable.username, username))
        await tx.delete(tasksTable).where(eq(tasksTable.username, username))
        await tx.delete(reviewsTable).where(eq(reviewsTable.username, username))

        if (taskValues.length > 0) {
          await tx.insert(tasksTable).values(taskValues)
        }
        if (habitValues.length > 0) {
          await tx.insert(habitsTable).values(habitValues)
        }
        if (logValues.length > 0) {
          await tx.insert(habitLogsTable).values(logValues)
        }
        if (reviewValues.length > 0) {
          await tx.insert(reviewsTable).values(reviewValues)
        }
      })
    },
  }
}

interface InMemoryTaskRecord extends PdcaTask {
  username: string
  orderSeq: number
}

interface InMemoryHabitRecord {
  id: string
  username: string
  name: string
  targetMinutes: number
  sortOrder: number
}

interface InMemoryHabitLogRecord {
  id: string
  username: string
  habitId: string
  date: string
  done: boolean
  actualMinutes: number
}

interface InMemoryReviewRecord extends DailyReview {
  id: string
  username: string
  date: string
}

export function createInMemoryRepository(): PdcaRepository {
  let seq = 0
  let tasks: InMemoryTaskRecord[] = []
  let habits: InMemoryHabitRecord[] = []
  let habitLogs: InMemoryHabitLogRecord[] = []
  let reviews: InMemoryReviewRecord[] = []

  const cloneTask = (record: InMemoryTaskRecord): PdcaTask => ({
    id: record.id,
    date: record.date,
    category: record.category,
    isUnplanned: record.isUnplanned,
    title: record.title,
    planStart: record.planStart,
    planMinutes: record.planMinutes,
    actualStart: record.actualStart,
    actualMinutes: record.actualMinutes,
    status: record.status,
    planNote: record.planNote,
    actualNote: record.actualNote,
    checkReason: record.checkReason,
  })

  return {
    async getWorkspace(username: string, date: string): Promise<WorkspacePayload> {
      assertDateString(date, 'date')
      const taskStartDate = addDays(date, -6)
      const logStartDate = addDays(date, -35)

      const matchedTasks = tasks
        .filter((t) => t.username === username && t.date >= taskStartDate && t.date <= date)
        .sort((a, b) => a.date.localeCompare(b.date) || a.orderSeq - b.orderSeq)
        .map(cloneTask)

      const userHabits = habits
        .filter((h) => h.username === username)
        .sort((a, b) => a.sortOrder - b.sortOrder)

      const userLogs = habitLogs.filter(
        (l) => l.username === username && l.date >= logStartDate && l.date <= date
      )

      const assembledHabits: PdcaHabit[] = userHabits.map((h) => {
        const logs: Record<string, HabitLogEntry> = {}
        for (const log of userLogs) {
          if (log.habitId === h.id) {
            logs[log.date] = {
              done: log.done,
              actualMinutes: log.actualMinutes,
            }
          }
        }
        return {
          id: h.id,
          name: h.name,
          targetMinutes: h.targetMinutes,
          logs,
        }
      })

      const foundReview = reviews.find((r) => r.username === username && r.date === date)
      const review: DailyReview = foundReview
        ? {
            wins: foundReview.wins,
            blockers: foundReview.blockers,
            actNext: foundReview.actNext,
          }
        : { wins: '', blockers: '', actNext: '' }

      return {
        date,
        tasks: matchedTasks,
        habits: assembledHabits,
        review,
      }
    },

    async createTask(username: string, input: CreateTaskInput): Promise<PdcaTask> {
      const normalized = parseCreateTaskInput(input)
      seq += 1
      const record: InMemoryTaskRecord = {
        id: generateScopedId(username),
        username,
        orderSeq: seq,
        ...normalized,
      }
      tasks.push(record)
      return cloneTask(record)
    },

    async updateTask(
      username: string,
      id: string,
      patch: UpdateTaskPatch
    ): Promise<PdcaTask | null> {
      const normalizedPatch = parseUpdateTaskPatch(patch)
      const target = tasks.find((t) => t.id === id && t.username === username)
      if (!target) {
        return null
      }

      if (normalizedPatch.date !== undefined) target.date = normalizedPatch.date
      if (normalizedPatch.category !== undefined) target.category = normalizedPatch.category
      if (normalizedPatch.isUnplanned !== undefined) {
        target.isUnplanned = normalizedPatch.isUnplanned
      }
      if (normalizedPatch.title !== undefined) target.title = normalizedPatch.title
      if (normalizedPatch.planStart !== undefined) target.planStart = normalizedPatch.planStart
      if (normalizedPatch.planMinutes !== undefined) {
        target.planMinutes = normalizedPatch.planMinutes
      }
      if (normalizedPatch.actualStart !== undefined) {
        target.actualStart = normalizedPatch.actualStart
      }
      if (normalizedPatch.actualMinutes !== undefined) {
        target.actualMinutes = normalizedPatch.actualMinutes
      }
      if (normalizedPatch.status !== undefined) target.status = normalizedPatch.status
      if (normalizedPatch.planNote !== undefined) target.planNote = normalizedPatch.planNote
      if (normalizedPatch.actualNote !== undefined) target.actualNote = normalizedPatch.actualNote
      if (normalizedPatch.checkReason !== undefined) {
        target.checkReason = normalizedPatch.checkReason
      }

      return cloneTask(target)
    },

    async deleteTask(username: string, id: string): Promise<boolean> {
      const prevLen = tasks.length
      tasks = tasks.filter((t) => !(t.id === id && t.username === username))
      return tasks.length < prevLen
    },

    async deferUnfinishedTasks(username: string, date: string): Promise<DeferTasksResult> {
      assertDateString(date, 'date')
      const targetDate = addDays(date, 1)
      const unfinished = tasks
        .filter(
          (t) =>
            t.username === username &&
            t.date === date &&
            (t.status === 'planned' || t.status === 'in_progress')
        )
        .sort((a, b) => a.orderSeq - b.orderSeq)

      if (unfinished.length === 0) {
        return {
          deferredCount: 0,
          targetDate,
          deferredTaskIds: [],
          createdTasks: [],
        }
      }

      const deferredTaskIds: string[] = []
      const createdTasks: PdcaTask[] = []

      for (const item of unfinished) {
        item.status = 'deferred'
        deferredTaskIds.push(item.id)

        seq += 1
        const nextRecord: InMemoryTaskRecord = {
          id: generateScopedId(username),
          username,
          orderSeq: seq,
          date: targetDate,
          category: item.category,
          isUnplanned: false,
          title: item.title,
          planStart: item.planStart || '09:30',
          planMinutes: item.planMinutes > 0 ? item.planMinutes : 30,
          actualStart: '',
          actualMinutes: 0,
          status: 'planned',
          planNote: buildDeferredPlanNote(date, item.planNote),
          actualNote: '',
          checkReason: '',
        }
        tasks.push(nextRecord)
        createdTasks.push(cloneTask(nextRecord))
      }

      return {
        deferredCount: createdTasks.length,
        targetDate,
        deferredTaskIds,
        createdTasks,
      }
    },

    async createHabit(username: string, input: CreateHabitInput): Promise<PdcaHabit> {
      const normalized = parseCreateHabitInput(input)
      const userHabits = habits.filter((h) => h.username === username)
      const nextSortOrder = userHabits.reduce((max, h) => Math.max(max, h.sortOrder), -1) + 1
      const record: InMemoryHabitRecord = {
        id: generateScopedId(username),
        username,
        name: normalized.name,
        targetMinutes: normalized.targetMinutes,
        sortOrder: nextSortOrder,
      }
      habits.push(record)
      return {
        id: record.id,
        name: record.name,
        targetMinutes: record.targetMinutes,
        logs: {},
      }
    },

    async deleteHabit(username: string, id: string): Promise<boolean> {
      const prevLen = habits.length
      habits = habits.filter((h) => !(h.id === id && h.username === username))
      if (habits.length === prevLen) {
        return false
      }
      habitLogs = habitLogs.filter((l) => !(l.habitId === id && l.username === username))
      return true
    },

    async upsertHabitLog(
      username: string,
      habitId: string,
      date: string,
      entry: HabitLogEntry
    ): Promise<HabitLogEntry | null> {
      assertDateString(date, 'date')
      const normalizedEntry = parseHabitLogInput(entry)
      const ownedHabit = habits.find((h) => h.id === habitId && h.username === username)
      if (!ownedHabit) {
        return null
      }

      const existing = habitLogs.find(
        (l) => l.habitId === habitId && l.date === date && l.username === username
      )
      if (existing) {
        existing.done = normalizedEntry.done
        existing.actualMinutes = normalizedEntry.actualMinutes
      } else {
        habitLogs.push({
          id: generateScopedId(username),
          username,
          habitId,
          date,
          done: normalizedEntry.done,
          actualMinutes: normalizedEntry.actualMinutes,
        })
      }

      return {
        done: normalizedEntry.done,
        actualMinutes: normalizedEntry.actualMinutes,
      }
    },

    async upsertReview(
      username: string,
      date: string,
      review: DailyReview
    ): Promise<DailyReview> {
      assertDateString(date, 'date')
      const normalizedReview = parseDailyReviewInput(review)
      const existing = reviews.find((r) => r.username === username && r.date === date)
      if (existing) {
        existing.wins = normalizedReview.wins
        existing.blockers = normalizedReview.blockers
        existing.actNext = normalizedReview.actNext
      } else {
        reviews.push({
          id: generateScopedId(username),
          username,
          date,
          ...normalizedReview,
        })
      }
      return { ...normalizedReview }
    },

    async exportBackup(username: string): Promise<BackupPayload> {
      const exportedTasks = tasks
        .filter((t) => t.username === username)
        .sort((a, b) => a.date.localeCompare(b.date) || a.orderSeq - b.orderSeq)
        .map(cloneTask)

      const userHabits = habits
        .filter((h) => h.username === username)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      const userLogs = habitLogs.filter((l) => l.username === username)

      const exportedHabits: PdcaHabit[] = userHabits.map((h) => {
        const logs: Record<string, HabitLogEntry> = {}
        for (const log of userLogs) {
          if (log.habitId === h.id) {
            logs[log.date] = {
              done: log.done,
              actualMinutes: log.actualMinutes,
            }
          }
        }
        return {
          id: h.id,
          name: h.name,
          targetMinutes: h.targetMinutes,
          logs,
        }
      })

      const exportedReviews: Record<string, DailyReview> = {}
      for (const rev of reviews.filter((r) => r.username === username)) {
        exportedReviews[rev.date] = {
          wins: rev.wins,
          blockers: rev.blockers,
          actNext: rev.actNext,
        }
      }

      return {
        tasks: exportedTasks,
        habits: exportedHabits,
        reviews: exportedReviews,
      }
    },

    async replaceWithBackup(username: string, payload: BackupPayload): Promise<void> {
      // Validate all incoming records atomically before mutating state
      const seenTaskIds = new Set<string>()
      const nextTasks: InMemoryTaskRecord[] = payload.tasks.map((task) => {
        seq += 1
        return {
          id: ensureScopedId(username, task.id, seenTaskIds),
          username,
          orderSeq: seq,
          date: assertDateString(task.date, 'task.date'),
          category: assertTaskCategory(task.category, 'task.category'),
          isUnplanned: Boolean(task.isUnplanned),
          title: assertTitle(task.title, 'task.title'),
          planStart: assertTimeString(task.planStart ?? '', 'task.planStart'),
          planMinutes: assertMinutes(task.planMinutes ?? 0, 'task.planMinutes'),
          actualStart: assertTimeString(task.actualStart ?? '', 'task.actualStart'),
          actualMinutes: assertMinutes(task.actualMinutes ?? 0, 'task.actualMinutes'),
          status: assertTaskStatus(task.status, 'task.status'),
          planNote: assertString(task.planNote ?? '', 'task.planNote'),
          actualNote: assertString(task.actualNote ?? '', 'task.actualNote'),
          checkReason: assertString(task.checkReason ?? '', 'task.checkReason'),
        }
      })

      const seenHabitIds = new Set<string>()
      const nextHabits: InMemoryHabitRecord[] = []
      const nextLogs: InMemoryHabitLogRecord[] = []

      payload.habits.forEach((habit, index) => {
        const scopedHabitId = ensureScopedId(username, habit.id, seenHabitIds)
        nextHabits.push({
          id: scopedHabitId,
          username,
          name: assertTitle(habit.name, 'habit.name'),
          targetMinutes: assertMinutes(habit.targetMinutes, 'habit.targetMinutes'),
          sortOrder: index,
        })

        for (const [logDate, entry] of Object.entries(habit.logs ?? {})) {
          assertDateString(logDate, 'habit.logs.date')
          const validatedEntry = parseHabitLogInput(entry)
          nextLogs.push({
            id: generateScopedId(username),
            username,
            habitId: scopedHabitId,
            date: logDate,
            done: validatedEntry.done,
            actualMinutes: validatedEntry.actualMinutes,
          })
        }
      })

      const nextReviews: InMemoryReviewRecord[] = Object.entries(payload.reviews ?? {}).map(
        ([revDate, rev]) => {
          assertDateString(revDate, 'reviews.date')
          const validatedRev = parseDailyReviewInput(rev)
          return {
            id: generateScopedId(username),
            username,
            date: revDate,
            ...validatedRev,
          }
        }
      )

      tasks = [...tasks.filter((t) => t.username !== username), ...nextTasks]
      habits = [...habits.filter((h) => h.username !== username), ...nextHabits]
      habitLogs = [...habitLogs.filter((l) => l.username !== username), ...nextLogs]
      reviews = [...reviews.filter((r) => r.username !== username), ...nextReviews]
    },
  }
}

let testingRepositoryOverride: PdcaRepository | null = null
let defaultPgRepository: PdcaRepository | null = null

export function setRepositoryForTesting(repo: PdcaRepository | null): void {
  testingRepositoryOverride = repo
}

export function getRepository(): PdcaRepository {
  if (testingRepositoryOverride) {
    return testingRepositoryOverride
  }
  if (!defaultPgRepository) {
    defaultPgRepository = createPgRepository()
  }
  return defaultPgRepository
}
