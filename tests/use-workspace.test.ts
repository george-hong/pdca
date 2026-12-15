import { describe, expect, it, vi } from 'vitest'
import {
  computeToggledHabitLog,
  createInitialWorkspaceState,
  extractErrorMessage,
  readJsonSafe,
  runOptimisticHabitToggle,
  runOptimisticTaskPatchCommit,
  workspaceReducer,
  type WorkspaceAction,
  type WorkspaceDataState,
} from '@/hooks/useWorkspace'
import type { HabitLogEntry, PdcaHabit, PdcaTask } from '@/types/pdca'

function buildSampleTask(overrides: Partial<PdcaTask> = {}): PdcaTask {
  return {
    id: 'admin_task_1',
    date: '2026-12-11',
    category: 'work',
    isUnplanned: false,
    title: '完成 PDCA 甘特图联调',
    planStart: '09:00',
    planMinutes: 60,
    actualStart: '',
    actualMinutes: 0,
    status: 'planned',
    planNote: '覆盖乐观回滚用例',
    actualNote: '',
    checkReason: '',
    ...overrides,
  }
}

function buildSampleHabit(overrides: Partial<PdcaHabit> = {}): PdcaHabit {
  return {
    id: 'admin_habit_1',
    name: '晨间技术阅读',
    targetMinutes: 35,
    logs: {},
    ...overrides,
  }
}

function createStoreHarness(initial: WorkspaceDataState) {
  let state = initial
  return {
    getState: () => state,
    dispatch: (action: WorkspaceAction) => {
      state = workspaceReducer(state, action)
    },
  }
}

describe('useWorkspace optimistic reducer & rollback coordination', () => {
  it('rolls back multi-frame optimistic drag changes of planStart to the exact pre-drag snapshot when PATCH fails', async () => {
    const originalTask = buildSampleTask({ planStart: '09:00', planMinutes: 60 })
    const store = createStoreHarness(
      createInitialWorkspaceState({
        date: '2026-12-11',
        tasks: [originalTask],
      })
    )

    // Simulate multiple mousemove frames during Gantt drag
    store.dispatch({
      type: 'TASK_OPTIMISTIC_PATCH',
      id: originalTask.id,
      patch: { planStart: '09:15' },
    })
    store.dispatch({
      type: 'TASK_OPTIMISTIC_PATCH',
      id: originalTask.id,
      patch: { planStart: '09:45' },
    })
    store.dispatch({
      type: 'TASK_OPTIMISTIC_PATCH',
      id: originalTask.id,
      patch: { planStart: '10:30', planMinutes: 90 },
    })

    expect(store.getState().tasks[0]?.planStart).toBe('10:30')
    expect(store.getState().tasks[0]?.planMinutes).toBe(90)
    expect(store.getState().taskSnapshots[originalTask.id]?.planStart).toBe('09:00')

    const onToast = vi.fn()
    const failingPatch = vi.fn().mockRejectedValue(new Error('更新任务失败：服务暂时不可用'))

    const result = await runOptimisticTaskPatchCommit({
      getState: store.getState,
      dispatch: store.dispatch,
      id: originalTask.id,
      patch: { planStart: '10:30', planMinutes: 90 },
      patchRequest: failingPatch,
      onToast,
    })

    expect(result).toBeNull()
    expect(failingPatch).toHaveBeenCalledWith(originalTask.id, {
      planStart: '10:30',
      planMinutes: 90,
    })
    // Must rollback to '09:00' / 60 (pre-drag snapshot), NOT intermediate '09:45'
    expect(store.getState().tasks[0]?.planStart).toBe('09:00')
    expect(store.getState().tasks[0]?.planMinutes).toBe(60)
    expect(store.getState().taskSnapshots[originalTask.id]).toBeUndefined()
    expect(onToast).toHaveBeenCalledWith('更新任务失败：服务暂时不可用')
  })

  it('commits server-confirmed task and clears snapshot when PATCH succeeds after drag', async () => {
    const originalTask = buildSampleTask({ planStart: '09:00', planMinutes: 60 })
    const store = createStoreHarness(
      createInitialWorkspaceState({
        date: '2026-12-11',
        tasks: [originalTask],
      })
    )

    store.dispatch({
      type: 'TASK_OPTIMISTIC_PATCH',
      id: originalTask.id,
      patch: { planStart: '11:00' },
    })

    const onToast = vi.fn()
    const serverTask: PdcaTask = { ...originalTask, planStart: '11:00' }
    const patchRequest = vi.fn().mockResolvedValue(serverTask)

    const committed = await runOptimisticTaskPatchCommit({
      getState: store.getState,
      dispatch: store.dispatch,
      id: originalTask.id,
      patch: { planStart: '11:00' },
      patchRequest,
      onToast,
    })

    expect(committed).toEqual(serverTask)
    expect(store.getState().tasks[0]?.planStart).toBe('11:00')
    expect(store.getState().taskSnapshots[originalTask.id]).toBeUndefined()
    expect(onToast).toHaveBeenCalledWith('已更新甘特图时段')
  })

  it('rolls back direct commitTaskPatch (without prior drag frames) when PATCH fails', async () => {
    const originalTask = buildSampleTask({ status: 'planned', actualMinutes: 0 })
    const store = createStoreHarness(
      createInitialWorkspaceState({
        date: '2026-12-11',
        tasks: [originalTask],
      })
    )

    const onToast = vi.fn()
    const result = await runOptimisticTaskPatchCommit({
      getState: store.getState,
      dispatch: store.dispatch,
      id: originalTask.id,
      patch: { status: 'done', actualStart: '09:00', actualMinutes: 60 },
      patchRequest: vi.fn().mockRejectedValue(new Error('网络中断')),
      onToast,
    })

    expect(result).toBeNull()
    expect(store.getState().tasks[0]?.status).toBe('planned')
    expect(store.getState().tasks[0]?.actualMinutes).toBe(0)
    expect(onToast).toHaveBeenCalledWith('网络中断')
  })

  it('optimistically toggles habit log done & targetMinutes locally and rolls back on PUT failure', async () => {
    const habit = buildSampleHabit({ targetMinutes: 40, logs: {} })
    const date = '2026-12-11'

    expect(computeToggledHabitLog(habit, date)).toEqual({
      done: true,
      actualMinutes: 40,
    })

    const store = createStoreHarness(
      createInitialWorkspaceState({
        date,
        habits: [habit],
      })
    )

    let resolvePut!: (entry: HabitLogEntry) => void
    const pendingPut = new Promise<HabitLogEntry>((resolve) => {
      resolvePut = resolve
    })
    const onToast = vi.fn()

    const togglePromise = runOptimisticHabitToggle({
      getState: store.getState,
      dispatch: store.dispatch,
      habitId: habit.id,
      date,
      putLogRequest: () => pendingPut,
      onToast,
    })

    // Immediately updated locally before PUT resolves
    expect(store.getState().habits[0]?.logs[date]).toEqual({
      done: true,
      actualMinutes: 40,
    })

    resolvePut({ done: true, actualMinutes: 40 })
    expect(await togglePromise).toBe(true)
    expect(store.getState().habits[0]?.logs[date]).toEqual({
      done: true,
      actualMinutes: 40,
    })

    // Toggle back to undone -> optimistic { done: false, actualMinutes: 0 }
    expect(computeToggledHabitLog(store.getState().habits[0]!, date)).toEqual({
      done: false,
      actualMinutes: 0,
    })

    // Now simulate failure during toggle off -> should roll back to { done: true, actualMinutes: 40 }
    const failedToggle = await runOptimisticHabitToggle({
      getState: store.getState,
      dispatch: store.dispatch,
      habitId: habit.id,
      date,
      putLogRequest: vi.fn().mockRejectedValue(new Error('打卡同步失败')),
      onToast,
    })

    expect(failedToggle).toBe(false)
    expect(store.getState().habits[0]?.logs[date]).toEqual({
      done: true,
      actualMinutes: 40,
    })
    expect(onToast).toHaveBeenCalledWith('打卡同步失败')
  })

  it('handles TASK_ADDED, TASK_DELETED, TASKS_DEFERRED, HABIT_ADDED, HABIT_DELETED, and REVIEW_SAVED cleanly', () => {
    const t1 = buildSampleTask({ id: 'admin_t1', date: '2026-12-11', status: 'planned' })
    const t2 = buildSampleTask({ id: 'admin_t2', date: '2026-12-11', status: 'done' })
    let state = createInitialWorkspaceState({
      date: '2026-12-11',
      tasks: [t1],
    })

    state = workspaceReducer(state, { type: 'TASK_ADDED', task: t2 })
    expect(state.tasks).toHaveLength(2)

    const tomorrowTask = buildSampleTask({
      id: 'admin_t1_next',
      date: '2026-12-12',
      status: 'planned',
    })
    state = workspaceReducer(state, {
      type: 'TASKS_DEFERRED',
      deferredTaskIds: ['admin_t1'],
      createdTasks: [tomorrowTask],
      windowStartDate: '2026-12-05',
      windowEndDate: '2026-12-11',
    })
    expect(state.tasks.find((item) => item.id === 'admin_t1')?.status).toBe('deferred')
    expect(state.tasks.find((item) => item.id === 'admin_t2')?.status).toBe('done')
    // Next-day task outside [2026-12-05, 2026-12-11] window is not duplicated into current window
    expect(state.tasks.some((item) => item.id === 'admin_t1_next')).toBe(false)

    state = workspaceReducer(state, { type: 'TASK_DELETED', id: 'admin_t2' })
    expect(state.tasks).toHaveLength(1)

    const habit = buildSampleHabit({ id: 'admin_h1' })
    state = workspaceReducer(state, { type: 'HABIT_ADDED', habit })
    expect(state.habits).toHaveLength(1)

    state = workspaceReducer(state, { type: 'HABIT_DELETED', id: 'admin_h1' })
    expect(state.habits).toHaveLength(0)

    state = workspaceReducer(state, {
      type: 'REVIEW_SAVED',
      review: {
        wins: '完成乐观回滚封装',
        blockers: '无',
        actNext: '接入甘特图拖拽视图',
      },
    })
    expect(state.review.wins).toBe('完成乐观回滚封装')
  })

  it('readJsonSafe and extractErrorMessage handle non-JSON 502/504 responses without throwing SyntaxError', async () => {
    const html502 = new Response('<html><body>502 Bad Gateway</body></html>', {
      status: 502,
      headers: { 'content-type': 'text/html' },
    })
    const parsed502 = await readJsonSafe(html502)
    expect(parsed502).toBeNull()
    expect(extractErrorMessage(parsed502, '加载工作台数据失败', html502.status)).toBe(
      '加载工作台数据失败（HTTP 502）'
    )

    const text504 = new Response('Gateway Timeout', { status: 504 })
    const parsed504 = await readJsonSafe(text504)
    expect(parsed504).toBeNull()
    expect(extractErrorMessage(parsed504, '保存任务更新失败', text504.status)).toBe(
      '保存任务更新失败（HTTP 504）'
    )

    const json400 = new Response(JSON.stringify({ error: '任务标题不能为空' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    })
    const parsed400 = await readJsonSafe(json400)
    expect(extractErrorMessage(parsed400, '创建任务失败', json400.status)).toBe('任务标题不能为空')
  })
})
