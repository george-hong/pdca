import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppConfig } from '@/lib/config'
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth'
import {
  createInMemoryRepository,
  createPgRepository,
  normalizeAndScopeBackup,
  setRepositoryForTesting,
  type PdcaRepository,
} from '@/lib/repository'
import { GET as workspaceGet } from '@/app/api/workspace/route'
import { POST as tasksPost } from '@/app/api/tasks/route'
import { PATCH as taskPatch, DELETE as taskDelete } from '@/app/api/tasks/[id]/route'
import { POST as tasksDeferPost } from '@/app/api/tasks/defer/route'
import { POST as habitsPost } from '@/app/api/habits/route'
import { DELETE as habitDelete } from '@/app/api/habits/[id]/route'
import { PUT as habitLogPut } from '@/app/api/habits/[id]/logs/[date]/route'
import { PUT as reviewPut } from '@/app/api/reviews/[date]/route'
import { GET as backupExportGet } from '@/app/api/backup/export/route'
import { POST as backupImportPost } from '@/app/api/backup/import/route'
import { POST as backupSeedDemoPost } from '@/app/api/backup/seed-demo/route'
import type { BackupPayload, PdcaHabit, PdcaTask, WorkspacePayload } from '@/types/pdca'

function createTestConfig(): AppConfig {
  return {
    database: {
      host: '127.0.0.1',
      port: 5432,
      database: 'pdca_test',
      user: 'postgres',
      password: 'pg_password',
      ssl: false,
      maxConnections: 5,
    },
    auth: {
      jwtSecret: 'task-4-workspace-api-unit-test-jwt-secret-key',
      sessionDays: 30,
      cookieSecure: false,
      accounts: [
        { username: 'alice', password: 'alice-password' },
        { username: 'bob', password: 'bob-password' },
      ],
    },
  }
}

async function buildAuthCookieHeader(username: string, config: AppConfig): Promise<string> {
  const token = await signSessionToken(username, config)
  return `${SESSION_COOKIE_NAME}=${token}`
}

describe('Task 4: PostgreSQL Repository & Business API Route Handlers', () => {
  let tempDir: string
  let tempConfigPath: string
  let testConfig: AppConfig
  let repo: PdcaRepository
  const originalConfigEnv = process.env.APP_CONFIG_PATH

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'pdca-task4-test-'))
    tempConfigPath = join(tempDir, 'app.config.json')
    testConfig = createTestConfig()
    writeFileSync(tempConfigPath, JSON.stringify(testConfig, null, 2), 'utf-8')
    process.env.APP_CONFIG_PATH = tempConfigPath

    repo = createInMemoryRepository()
    setRepositoryForTesting(repo)
  })

  afterEach(() => {
    setRepositoryForTesting(null)
    if (originalConfigEnv === undefined) {
      delete process.env.APP_CONFIG_PATH
    } else {
      process.env.APP_CONFIG_PATH = originalConfigEnv
    }
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('1. returns 401 when accessing /api/workspace, /api/tasks, /api/backup/export (and other protected routes) without a valid session cookie', async () => {
    const resWorkspaceNoCookie = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-12-11')
    )
    expect(resWorkspaceNoCookie.status).toBe(401)

    const resWorkspaceTampered = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-12-11', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=invalid.jwt.token` },
      })
    )
    expect(resWorkspaceTampered.status).toBe(401)

    const resTasks = await tasksPost(
      new Request('http://localhost/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          date: '2026-12-11',
          category: 'work',
          title: '未授权任务',
          planStart: '09:00',
          planMinutes: 30,
        }),
      })
    )
    expect(resTasks.status).toBe(401)

    const resExport = await backupExportGet(new Request('http://localhost/api/backup/export'))
    expect(resExport.status).toBe(401)

    const resDefer = await tasksDeferPost(
      new Request('http://localhost/api/tasks/defer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ date: '2026-12-11' }),
      })
    )
    expect(resDefer.status).toBe(401)
  })

  it('2. normalizeAndScopeBackup fills omitted legacy fields, generates non-colliding ${username}_${uuid} PKs for alice & bob, and preserves habit.logs', async () => {
    const legacyPrototypeJson = {
      tasks: [
        {
          id: 't1',
          date: '2026-12-11',
          category: 'work',
          // isUnplanned, planNote, actualNote, checkReason intentionally omitted like prototype HTML
          title: '原型遗留计划任务',
          planStart: '09:00',
          planMinutes: 60,
          actualStart: '09:15',
          actualMinutes: 45,
          status: 'done',
        },
      ],
      habits: [
        {
          id: 'h1',
          name: '早间 10 分钟列今日 Plan',
          targetMinutes: 10,
          logs: {
            '2026-12-09': { done: true, actualMinutes: 10 },
            '2026-12-10': { done: false, actualMinutes: 0 },
            '2026-12-11': { done: true, actualMinutes: 12 },
          },
        },
      ],
    }

    const aliceBackup = normalizeAndScopeBackup('alice', legacyPrototypeJson)
    const bobBackup = normalizeAndScopeBackup('bob', legacyPrototypeJson)

    expect(aliceBackup.tasks).toHaveLength(1)
    expect(bobBackup.tasks).toHaveLength(1)

    const aliceTask = aliceBackup.tasks[0]!
    const bobTask = bobBackup.tasks[0]!

    expect(aliceTask.id).toMatch(/^alice_[0-9a-f-]+$/i)
    expect(bobTask.id).toMatch(/^bob_[0-9a-f-]+$/i)
    expect(aliceTask.id).not.toBe('t1')
    expect(bobTask.id).not.toBe('t1')
    expect(aliceTask.id).not.toBe(bobTask.id)
    expect(aliceTask.id.length).toBeLessThanOrEqual(64)
    expect(bobTask.id.length).toBeLessThanOrEqual(64)

    // Omitted legacy fields filled with defaults
    expect(aliceTask.isUnplanned).toBe(false)
    expect(aliceTask.planNote).toBe('')
    expect(aliceTask.actualNote).toBe('')
    expect(aliceTask.checkReason).toBe('')
    expect(aliceBackup.reviews).toEqual({})

    const aliceHabit = aliceBackup.habits[0]!
    const bobHabit = bobBackup.habits[0]!
    expect(aliceHabit.id).toMatch(/^alice_[0-9a-f-]+$/i)
    expect(bobHabit.id).toMatch(/^bob_[0-9a-f-]+$/i)
    expect(aliceHabit.id).not.toBe('h1')
    expect(aliceHabit.id).not.toBe(bobHabit.id)
    expect(aliceHabit.logs).toEqual({
      '2026-12-09': { done: true, actualMinutes: 10 },
      '2026-12-10': { done: false, actualMinutes: 0 },
      '2026-12-11': { done: true, actualMinutes: 12 },
    })

    // Both alice and bob can import the exact same prototype JSON via /api/backup/import without collision
    const aliceCookie = await buildAuthCookieHeader('alice', testConfig)
    const bobCookie = await buildAuthCookieHeader('bob', testConfig)

    const aliceImportRes = await backupImportPost(
      new Request('http://localhost/api/backup/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify(legacyPrototypeJson),
      })
    )
    expect(aliceImportRes.status).toBe(200)

    const bobImportRes = await backupImportPost(
      new Request('http://localhost/api/backup/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: bobCookie },
        body: JSON.stringify(legacyPrototypeJson),
      })
    )
    expect(bobImportRes.status).toBe(200)

    const aliceExport = (await (
      await backupExportGet(
        new Request('http://localhost/api/backup/export', { headers: { cookie: aliceCookie } })
      )
    ).json()) as BackupPayload
    const bobExport = (await (
      await backupExportGet(
        new Request('http://localhost/api/backup/export', { headers: { cookie: bobCookie } })
      )
    ).json()) as BackupPayload

    expect(aliceExport.tasks[0]?.id).not.toBe(bobExport.tasks[0]?.id)
    expect(aliceExport.habits[0]?.id).not.toBe(bobExport.habits[0]?.id)
    expect(aliceExport.habits[0]?.logs['2026-12-11']).toEqual({ done: true, actualMinutes: 12 })
  })

  it('3. enforces strict cross-account isolation: bob receives 404 on PATCH/DELETE/PUT against alice task & habit IDs and alice data remains untouched', async () => {
    const aliceCookie = await buildAuthCookieHeader('alice', testConfig)
    const bobCookie = await buildAuthCookieHeader('bob', testConfig)

    // Alice creates a task
    const createTaskRes = await tasksPost(
      new Request('http://localhost/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({
          date: '2026-12-11',
          category: 'work',
          isUnplanned: false,
          title: 'Alice 核心架构评审',
          planStart: '10:00',
          planMinutes: 60,
          status: 'planned',
          planNote: '输出架构结论',
        }),
      })
    )
    expect(createTaskRes.status).toBe(201)
    const { task: aliceTask } = (await createTaskRes.json()) as { task: PdcaTask }
    expect(aliceTask.title).toBe('Alice 核心架构评审')

    // Alice creates a habit
    const createHabitRes = await habitsPost(
      new Request('http://localhost/api/habits', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({
          name: 'Alice 每日英语阅读',
          targetMinutes: 30,
        }),
      })
    )
    expect(createHabitRes.status).toBe(201)
    const { habit: aliceHabit } = (await createHabitRes.json()) as { habit: PdcaHabit }

    // Alice logs her habit on 2026-12-11
    const aliceLogRes = await habitLogPut(
      new Request(`http://localhost/api/habits/${aliceHabit.id}/logs/2026-12-11`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ done: true, actualMinutes: 30 }),
      }),
      { params: Promise.resolve({ id: aliceHabit.id, date: '2026-12-11' }) }
    )
    expect(aliceLogRes.status).toBe(200)

    // Bob attempts PATCH /api/tasks/[id] on Alice's task -> 404
    const bobPatchTaskRes = await taskPatch(
      new Request(`http://localhost/api/tasks/${aliceTask.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: bobCookie },
        body: JSON.stringify({ title: 'Bob 篡改标题', status: 'done' }),
      }),
      { params: Promise.resolve({ id: aliceTask.id }) }
    )
    expect(bobPatchTaskRes.status).toBe(404)

    // Bob attempts DELETE /api/tasks/[id] on Alice's task -> 404
    const bobDeleteTaskRes = await taskDelete(
      new Request(`http://localhost/api/tasks/${aliceTask.id}`, {
        method: 'DELETE',
        headers: { cookie: bobCookie },
      }),
      { params: Promise.resolve({ id: aliceTask.id }) }
    )
    expect(bobDeleteTaskRes.status).toBe(404)

    // Bob attempts PUT /api/habits/[id]/logs/[date] on Alice's habit -> 404
    const bobPutLogRes = await habitLogPut(
      new Request(`http://localhost/api/habits/${aliceHabit.id}/logs/2026-12-11`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie: bobCookie },
        body: JSON.stringify({ done: false, actualMinutes: 0 }),
      }),
      { params: Promise.resolve({ id: aliceHabit.id, date: '2026-12-11' }) }
    )
    expect(bobPutLogRes.status).toBe(404)

    // Bob attempts DELETE /api/habits/[id] on Alice's habit -> 404
    const bobDeleteHabitRes = await habitDelete(
      new Request(`http://localhost/api/habits/${aliceHabit.id}`, {
        method: 'DELETE',
        headers: { cookie: bobCookie },
      }),
      { params: Promise.resolve({ id: aliceHabit.id }) }
    )
    expect(bobDeleteHabitRes.status).toBe(404)

    // Verify Alice's workspace data is completely intact
    const aliceWsRes = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-12-11', {
        headers: { cookie: aliceCookie },
      })
    )
    expect(aliceWsRes.status).toBe(200)
    const aliceWs = (await aliceWsRes.json()) as WorkspacePayload
    expect(aliceWs.tasks).toHaveLength(1)
    expect(aliceWs.tasks[0]?.title).toBe('Alice 核心架构评审')
    expect(aliceWs.tasks[0]?.status).toBe('planned')
    expect(aliceWs.habits).toHaveLength(1)
    expect(aliceWs.habits[0]?.logs['2026-12-11']).toEqual({ done: true, actualMinutes: 30 })

    // Verify Bob's workspace is empty
    const bobWsRes = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-12-11', {
        headers: { cookie: bobCookie },
      })
    )
    const bobWs = (await bobWsRes.json()) as WorkspacePayload
    expect(bobWs.tasks).toHaveLength(0)
    expect(bobWs.habits).toHaveLength(0)
  })

  it('4. deferUnfinishedTasks only marks planned/in_progress tasks as deferred and creates tomorrow planned tasks with [顺延自 YYYY-MM-DD] note, ignoring done tasks', async () => {
    const plannedTask = await repo.createTask('alice', {
      date: '2026-12-11',
      category: 'work',
      isUnplanned: false,
      title: '编写集成测试',
      planStart: '14:00',
      planMinutes: 60,
      status: 'planned',
      planNote: '覆盖多租户场景',
    })

    const inProgressTask = await repo.createTask('alice', {
      date: '2026-12-11',
      category: 'habit',
      isUnplanned: false,
      title: '阅读系统设计论文',
      planStart: '20:00',
      planMinutes: 45,
      actualStart: '20:15',
      actualMinutes: 15,
      status: 'in_progress',
      planNote: '',
      actualNote: '读完前半章',
    })

    const doneTask = await repo.createTask('alice', {
      date: '2026-12-11',
      category: 'work',
      isUnplanned: false,
      title: '早会同步',
      planStart: '09:30',
      planMinutes: 15,
      actualStart: '09:30',
      actualMinutes: 15,
      status: 'done',
    })

    // Bob's unfinished task on the same date must not be affected
    const bobTask = await repo.createTask('bob', {
      date: '2026-12-11',
      category: 'work',
      isUnplanned: false,
      title: 'Bob 未完成事项',
      planStart: '11:00',
      planMinutes: 30,
      status: 'planned',
    })

    const aliceCookie = await buildAuthCookieHeader('alice', testConfig)
    const deferRes = await tasksDeferPost(
      new Request('http://localhost/api/tasks/defer', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ date: '2026-12-11' }),
      })
    )
    expect(deferRes.status).toBe(200)
    const deferBody = (await deferRes.json()) as {
      ok: boolean
      deferredCount: number
      targetDate: string
      createdTasks: PdcaTask[]
    }
    expect(deferBody.ok).toBe(true)
    expect(deferBody.deferredCount).toBe(2)
    expect(deferBody.targetDate).toBe('2026-12-12')
    expect(deferBody.createdTasks).toHaveLength(2)

    // Check 2026-12-12 workspace (includes [2026-12-06, 2026-12-12], so both days are visible)
    const wsNextDay = await repo.getWorkspace('alice', '2026-12-12')
    const tasksOn11 = wsNextDay.tasks.filter((t) => t.date === '2026-12-11')
    const tasksOn12 = wsNextDay.tasks.filter((t) => t.date === '2026-12-12')

    expect(tasksOn11.find((t) => t.id === plannedTask.id)?.status).toBe('deferred')
    expect(tasksOn11.find((t) => t.id === inProgressTask.id)?.status).toBe('deferred')
    expect(tasksOn11.find((t) => t.id === doneTask.id)?.status).toBe('done')

    expect(tasksOn12).toHaveLength(2)
    const deferredCopy1 = tasksOn12.find((t) => t.title === '编写集成测试')
    const deferredCopy2 = tasksOn12.find((t) => t.title === '阅读系统设计论文')

    expect(deferredCopy1).toBeDefined()
    expect(deferredCopy1?.status).toBe('planned')
    expect(deferredCopy1?.planNote).toContain('[顺延自 2026-12-11]')
    expect(deferredCopy1?.planNote).toContain('覆盖多租户场景')
    expect(deferredCopy1?.actualStart).toBe('')
    expect(deferredCopy1?.actualMinutes).toBe(0)

    expect(deferredCopy2).toBeDefined()
    expect(deferredCopy2?.status).toBe('planned')
    expect(deferredCopy2?.planNote).toContain('[顺延自 2026-12-11]')
    expect(deferredCopy2?.actualStart).toBe('')
    expect(deferredCopy2?.actualMinutes).toBe(0)

    // Bob's task remains 'planned'
    const bobWs = await repo.getWorkspace('bob', '2026-12-12')
    expect(bobWs.tasks).toHaveLength(1)
    expect(bobWs.tasks[0]?.id).toBe(bobTask.id)
    expect(bobWs.tasks[0]?.status).toBe('planned')
  })

  it('5. respects workspace query date windows ([date-6d, date] tasks & [date-35d, date] habit_logs), supports review upsert & seed-demo, and returns 400 on invalid inputs', async () => {
    const aliceCookie = await buildAuthCookieHeader('alice', testConfig)

    // Tasks outside and inside [2026-12-05, 2026-12-11]
    await repo.createTask('alice', {
      date: '2026-12-04',
      category: 'work',
      title: '窗口外早期任务',
      planStart: '09:00',
      planMinutes: 30,
    })
    await repo.createTask('alice', {
      date: '2026-12-05',
      category: 'work',
      title: '窗口左边界任务',
      planStart: '09:00',
      planMinutes: 30,
    })
    await repo.createTask('alice', {
      date: '2026-12-11',
      category: 'work',
      title: '当日任务',
      planStart: '10:00',
      planMinutes: 45,
    })
    await repo.createTask('alice', {
      date: '2026-12-12',
      category: 'work',
      title: '明日任务',
      planStart: '10:00',
      planMinutes: 45,
    })

    // Habit logs outside and inside [2026-11-06, 2026-12-11]
    const habit = await repo.createHabit('alice', { name: '晨跑', targetMinutes: 25 })
    await repo.upsertHabitLog('alice', habit.id, '2026-11-05', { done: true, actualMinutes: 25 })
    await repo.upsertHabitLog('alice', habit.id, '2026-11-06', { done: true, actualMinutes: 25 })
    await repo.upsertHabitLog('alice', habit.id, '2026-12-11', { done: true, actualMinutes: 30 })

    // Upsert review via PUT /api/reviews/[date]
    const reviewRes = await reviewPut(
      new Request('http://localhost/api/reviews/2026-12-11', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({
          wins: '完成仓储层开发',
          blockers: '无',
          actNext: '继续推进 UI 组件',
        }),
      }),
      { params: Promise.resolve({ date: '2026-12-11' }) }
    )
    expect(reviewRes.status).toBe(200)

    const wsRes = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-12-11', {
        headers: { cookie: aliceCookie },
      })
    )
    expect(wsRes.status).toBe(200)
    const ws = (await wsRes.json()) as WorkspacePayload
    expect(ws.tasks.map((t) => t.date)).toEqual(['2026-12-05', '2026-12-11'])
    expect(Object.keys(ws.habits[0]?.logs ?? {}).sort()).toEqual(['2026-11-06', '2026-12-11'])
    expect(ws.review).toEqual({
      wins: '完成仓储层开发',
      blockers: '无',
      actNext: '继续推进 UI 组件',
    })

    // Validation: invalid date, category, status, minutes out of [0, 1440] all return 400
    const badWorkspaceDateRes = await workspaceGet(
      new Request('http://localhost/api/workspace?date=2026-02-30', {
        headers: { cookie: aliceCookie },
      })
    )
    expect(badWorkspaceDateRes.status).toBe(400)

    const badCategoryRes = await tasksPost(
      new Request('http://localhost/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({
          date: '2026-12-11',
          category: 'invalid_cat',
          title: 'Bad category',
          planMinutes: 30,
        }),
      })
    )
    expect(badCategoryRes.status).toBe(400)

    const badMinutesRes = await tasksPost(
      new Request('http://localhost/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({
          date: '2026-12-11',
          category: 'work',
          title: 'Too many minutes',
          planMinutes: 1441,
        }),
      })
    )
    expect(badMinutesRes.status).toBe(400)

    const badPatchStatusRes = await taskPatch(
      new Request(`http://localhost/api/tasks/${ws.tasks[0]!.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ status: 'unknown_status' }),
      }),
      { params: Promise.resolve({ id: ws.tasks[0]!.id }) }
    )
    expect(badPatchStatusRes.status).toBe(400)

    const badHabitLogMinsRes = await habitLogPut(
      new Request(`http://localhost/api/habits/${habit.id}/logs/2026-12-11`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ done: true, actualMinutes: -5 }),
      }),
      { params: Promise.resolve({ id: habit.id, date: '2026-12-11' }) }
    )
    expect(badHabitLogMinsRes.status).toBe(400)

    const badImportRes = await backupImportPost(
      new Request('http://localhost/api/backup/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ tasks: 'not-an-array' }),
      })
    )
    expect(badImportRes.status).toBe(400)

    // Seed demo data via POST /api/backup/seed-demo
    const seedRes = await backupSeedDemoPost(
      new Request('http://localhost/api/backup/seed-demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: aliceCookie },
        body: JSON.stringify({ date: '2026-12-11' }),
      })
    )
    expect(seedRes.status).toBe(200)
    const exportedAfterSeed = await repo.exportBackup('alice')
    expect(exportedAfterSeed.tasks.length).toBeGreaterThanOrEqual(8)
    expect(exportedAfterSeed.habits).toHaveLength(3)
    expect(exportedAfterSeed.tasks.every((t) => t.id.startsWith('alice_'))).toBe(true)
  })

  it('6. createPgRepository initializes lazily without touching config at import/creation time and wraps deferUnfinishedTasks & replaceWithBackup in db.transaction', async () => {
    // Calling createPgRepository() without arguments does NOT eagerly call getDb() / loadAppConfig()
    delete process.env.APP_CONFIG_PATH
    expect(() => createPgRepository()).not.toThrow()
    process.env.APP_CONFIG_PATH = tempConfigPath

    let transactionCalls = 0
    const fakeTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: async () => [],
          }),
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
      insert: () => ({
        values: async () => [],
      }),
      update: () => ({
        set: () => ({
          where: async () => [],
        }),
      }),
    }

    const fakeDb = {
      transaction: async <T>(fn: (tx: typeof fakeTx) => Promise<T>): Promise<T> => {
        transactionCalls += 1
        return fn(fakeTx)
      },
    }

    const pgRepo = createPgRepository(fakeDb as unknown as ReturnType<typeof import('@/db').getDb>)
    await pgRepo.deferUnfinishedTasks('alice', '2026-12-11')
    expect(transactionCalls).toBe(1)

    await pgRepo.replaceWithBackup('alice', { tasks: [], habits: [], reviews: {} })
    expect(transactionCalls).toBe(2)
  })
})
