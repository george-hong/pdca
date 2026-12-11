import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIEW_HOURS,
  DEFAULT_VIEW_START_HOUR,
  TOTAL_DAY_MINS,
  addDays,
  addMinsToTime,
  clampMovedStart,
  clampResizedDuration,
  formatLocalDate,
  getRecentDays,
  offsetMinsToTime,
  timeToOffsetMins,
} from '@/lib/date'
import {
  buildMarkdownReport,
  computeDayKpis,
  computeHabitStreak,
} from '@/lib/pdca-metrics'
import { buildDemoBackup } from '@/lib/demo-seed'
import type { DailyReview, PdcaHabit, PdcaTask } from '@/types/pdca'

function makeTask(overrides: Partial<PdcaTask> & Pick<PdcaTask, 'id' | 'title'>): PdcaTask {
  return {
    id: overrides.id,
    date: overrides.date ?? '2026-12-11',
    category: overrides.category ?? 'work',
    isUnplanned: overrides.isUnplanned ?? false,
    title: overrides.title,
    planStart: overrides.planStart ?? '09:00',
    planMinutes: overrides.planMinutes ?? 60,
    actualStart: overrides.actualStart ?? '',
    actualMinutes: overrides.actualMinutes ?? 0,
    status: overrides.status ?? 'planned',
    planNote: overrides.planNote ?? '',
    actualNote: overrides.actualNote ?? '',
    checkReason: overrides.checkReason ?? '',
  }
}

describe('Task 3: PDCA core domain pure functions (date, metrics, streak, seed, markdown report)', () => {
  describe('date & 24h/15m timeline utilities', () => {
    it('exports expected 24h timeline constants and formats local dates without UTC drift', () => {
      expect(TOTAL_DAY_MINS).toBe(1440)
      expect(DEFAULT_VIEW_START_HOUR).toBe(7)
      expect(DEFAULT_VIEW_HOURS).toBe(14)

      // 00:15 local time would drift to previous day under UTC+8 if toISOString() were used
      const localEarlyMorning = new Date(2026, 11, 11, 0, 15, 0)
      expect(formatLocalDate(localEarlyMorning)).toBe('2026-12-11')

      expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
      expect(getRecentDays('2026-12-04', 7)).toEqual([
        '2026-11-28',
        '2026-11-29',
        '2026-11-30',
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
      ])
    })

    it('converts between HH:mm and offset minutes with 15m snapping and 24:00 end support', () => {
      expect(timeToOffsetMins('00:00')).toBe(0)
      expect(timeToOffsetMins('08:30')).toBe(510)
      expect(timeToOffsetMins('23:30')).toBe(1410)
      expect(timeToOffsetMins('')).toBe(60)

      expect(offsetMinsToTime(-30)).toBe('00:00')
      expect(offsetMinsToTime(517)).toBe('08:30')
      expect(offsetMinsToTime(520)).toBe('08:45')
      expect(offsetMinsToTime(1440)).toBe('23:45')

      expect(addMinsToTime('08:30', 45)).toBe('09:15')
      expect(addMinsToTime('23:30', 30)).toBe('24:00')
      expect(addMinsToTime('23:30', 90)).toBe('24:00')
      expect(addMinsToTime('00:15', -60)).toBe('00:00')
    })

    it('1. strictly clamps clampMovedStart and clampResizedDuration within [00:00, 24:00] and min 15m', () => {
      const offset2330 = timeToOffsetMins('23:30') // 1410

      // Dragging a 30m task starting at 23:30 right by +90m keeps end <= 24:00 (start clamped at 23:30)
      expect(clampMovedStart(offset2330, 30, 90)).toBe('23:30')
      expect(addMinsToTime(clampMovedStart(offset2330, 30, 90), 30)).toBe('24:00')

      // Dragging a 60m task from 22:30 (1350) right by +90m clamps start at 23:00 so end === 24:00
      expect(clampMovedStart(timeToOffsetMins('22:30'), 60, 90)).toBe('23:00')
      expect(addMinsToTime(clampMovedStart(timeToOffsetMins('22:30'), 60, 90), 60)).toBe('24:00')

      // Dragging left past 00:00 clamps at 00:00
      expect(clampMovedStart(timeToOffsetMins('00:30'), 45, -90)).toBe('00:00')

      // Stretching a 30m task starting at 23:30 right by +90m clamps duration to 30m (23:30 -> 24:00)
      expect(clampResizedDuration(offset2330, 30, 90)).toBe(30)

      // Stretching a 30m task starting at 23:00 (1380) right by +90m clamps duration to 60m (23:00 -> 24:00)
      expect(clampResizedDuration(timeToOffsetMins('23:00'), 30, 90)).toBe(60)

      // Shrinking below 15m clamps to minimum 15m
      expect(clampResizedDuration(timeToOffsetMins('09:00'), 30, -90)).toBe(15)
      expect(clampResizedDuration(timeToOffsetMins('09:00'), 15, -15)).toBe(15)

      // Snaps non-15m resize deltas to 15m steps
      expect(clampResizedDuration(timeToOffsetMins('09:00'), 30, 16)).toBe(45)
    })
  })

  describe('computeDayKpis', () => {
    it('2. excludes unplanned tasks from completionPct denominator while tracking unplannedCount and unplannedMins', () => {
      const date = '2026-12-11'
      const dayTasks: PdcaTask[] = [
        makeTask({
          id: 'p1',
          date,
          isUnplanned: false,
          title: '计划内任务 A',
          planMinutes: 60,
          actualStart: '09:00',
          actualMinutes: 60,
          status: 'done',
        }),
        makeTask({
          id: 'p2',
          date,
          isUnplanned: false,
          title: '计划内任务 B',
          planMinutes: 60,
          actualStart: '10:30',
          actualMinutes: 30,
          status: 'in_progress',
        }),
        makeTask({
          id: 'u1',
          date,
          isUnplanned: true,
          title: '计划外插单 C',
          planStart: '',
          planMinutes: 0,
          actualStart: '11:15',
          actualMinutes: 45,
          status: 'done',
        }),
      ]

      const habits: PdcaHabit[] = [
        {
          id: 'h1',
          name: '早间规划',
          targetMinutes: 10,
          logs: { [date]: { done: true, actualMinutes: 10 } },
        },
        {
          id: 'h2',
          name: '技术阅读',
          targetMinutes: 30,
          logs: { [date]: { done: false, actualMinutes: 0 } },
        },
      ]

      const kpis = computeDayKpis(dayTasks, habits, date)
      expect(kpis.completionPct).toBe(50)
      expect(kpis.donePlannedCount).toBe(1)
      expect(kpis.plannedCount).toBe(2)
      expect(kpis.unplannedCount).toBe(1)
      expect(kpis.unplannedMins).toBe(45)
      expect(kpis.planMins).toBe(120)
      expect(kpis.actualMins).toBe(135)
      expect(kpis.diffMins).toBe(15)
      expect(kpis.habitDoneCount).toBe(1)
      expect(kpis.habitTotalCount).toBe(2)
      expect(kpis.habitPct).toBe(50)
    })

    it('returns 0% safely when there are no planned tasks or no habits', () => {
      const date = '2026-12-11'
      const onlyUnplanned = [
        makeTask({
          id: 'u1',
          date,
          isUnplanned: true,
          title: '仅计划外任务',
          planStart: '',
          planMinutes: 0,
          actualStart: '14:00',
          actualMinutes: 30,
          status: 'done',
        }),
      ]
      const kpis = computeDayKpis(onlyUnplanned, [], date)
      expect(kpis.completionPct).toBe(0)
      expect(kpis.plannedCount).toBe(0)
      expect(kpis.unplannedCount).toBe(1)
      expect(kpis.habitPct).toBe(0)
    })
  })

  describe('computeHabitStreak', () => {
    it('3. preserves streak when today is unchecked but yesterday was checked, increments when today is checked, resets when yesterday is unchecked, and caps at 31 days', () => {
      const today = '2026-12-11'
      const d1 = addDays(today, -1)
      const d2 = addDays(today, -2)

      const habitPendingToday: PdcaHabit = {
        id: 'h1',
        name: '阅读',
        targetMinutes: 30,
        logs: {
          [d2]: { done: true, actualMinutes: 30 },
          [d1]: { done: true, actualMinutes: 30 },
          [today]: { done: false, actualMinutes: 0 },
        },
      }
      expect(computeHabitStreak(habitPendingToday, today)).toBe(2)

      const habitDoneToday: PdcaHabit = {
        ...habitPendingToday,
        logs: {
          ...habitPendingToday.logs,
          [today]: { done: true, actualMinutes: 30 },
        },
      }
      expect(computeHabitStreak(habitDoneToday, today)).toBe(3)

      const habitBrokenYesterday: PdcaHabit = {
        ...habitPendingToday,
        logs: {
          [d2]: { done: true, actualMinutes: 30 },
          [d1]: { done: false, actualMinutes: 0 },
          [today]: { done: false, actualMinutes: 0 },
        },
      }
      expect(computeHabitStreak(habitBrokenYesterday, today)).toBe(0)

      // 40 consecutive days -> capped at 31 days lookback (i = 0 .. -30)
      const longLogs: PdcaHabit['logs'] = {}
      for (let i = 0; i >= -39; i--) {
        longLogs[addDays(today, i)] = { done: true, actualMinutes: 20 }
      }
      expect(
        computeHabitStreak({ id: 'h_long', name: '长连胜', targetMinutes: 20, logs: longLogs }, today)
      ).toBe(31)
    })
  })

  describe('buildMarkdownReport & buildDemoBackup', () => {
    it('4. generates ordered ## 1. / ## 2. / ## 3. / ## 4. sections distinguishing planned vs unplanned tasks', () => {
      const anchorDate = '2026-12-11'
      const demo = buildDemoBackup(anchorDate)
      expect(demo.tasks).toHaveLength(8)
      expect(demo.habits).toHaveLength(3)
      expect(demo.reviews[anchorDate]).toBeDefined()

      const dayTasks = demo.tasks.filter((t) => t.date === anchorDate)
      const review: DailyReview = demo.reviews[anchorDate] ?? {
        wins: '',
        blockers: '',
        actNext: '',
      }

      const md = buildMarkdownReport(anchorDate, dayTasks, demo.habits, review)

      const h1Idx = md.indexOf('## 1. 计划内执行（Plan vs Do）')
      const h2Idx = md.indexOf('## 2. 计划外插入事项（Unplanned Do）')
      const h3Idx = md.indexOf('## 3. 习惯打卡情况')
      const h4Idx = md.indexOf('## 4. Check & Act（复盘与改进）')

      expect(h1Idx).toBeGreaterThan(0)
      expect(h2Idx).toBeGreaterThan(h1Idx)
      expect(h3Idx).toBeGreaterThan(h2Idx)
      expect(h4Idx).toBeGreaterThan(h3Idx)

      const sec1 = md.slice(h1Idx, h2Idx)
      const sec2 = md.slice(h2Idx, h3Idx)
      const sec3 = md.slice(h3Idx, h4Idx)
      const sec4 = md.slice(h4Idx)

      expect(sec1).toContain('梳理个人 PDCA 站点甘特图数据结构')
      expect(sec1).not.toContain('临时线上异常排查与同事协作沟通')
      expect(sec2).toContain('临时线上异常排查与同事协作沟通')
      expect(sec3).toContain('- [x] 早间 10 分钟列今日 Plan（目标 10m）')
      expect(sec3).toContain('- [ ] 技术阅读 / 学习输出（目标 30m）')
      expect(sec4).toContain('核心甘特图数据结构比预期快 15 分钟完成')

      // Fallback when there are no unplanned tasks and review fields are empty
      const emptyReviewMd = buildMarkdownReport(
        anchorDate,
        dayTasks.filter((t) => !t.isUnplanned),
        demo.habits,
        { wins: '', blockers: '', actNext: '' }
      )
      expect(emptyReviewMd).toContain('- 无计划外插入事项')
      expect(emptyReviewMd).toContain('- **关键成果**：（待补充）')
    })
  })
})
