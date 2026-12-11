import { describe, expect, it } from 'vitest'
import {
  calcCreateRangeFromPointer,
  calcHourWidthPx,
  filterTasks,
  type GanttFilter,
} from '@/components/gantt/gantt-helpers'
import { timeToOffsetMins } from '@/lib/date'
import type { PdcaTask } from '@/types/pdca'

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

describe('Task 6: Gantt Plan/Do pure logic helpers', () => {
  describe('filterTasks', () => {
    const targetDate = '2026-12-11'
    const otherDate = '2026-12-10'

    const sampleTasks: PdcaTask[] = [
      makeTask({
        id: 'w-late',
        date: targetDate,
        category: 'work',
        isUnplanned: false,
        title: '下午架构评审',
        planStart: '15:00',
        planMinutes: 60,
      }),
      makeTask({
        id: 'u-mid',
        date: targetDate,
        category: 'work',
        isUnplanned: true,
        title: '临时生产告警排查',
        planStart: '',
        planMinutes: 0,
        actualStart: '11:15',
        actualMinutes: 45,
        status: 'done',
      }),
      makeTask({
        id: 'h-early',
        date: targetDate,
        category: 'habit',
        isUnplanned: false,
        title: '早间英语阅读',
        planStart: '07:30',
        planMinutes: 30,
      }),
      makeTask({
        id: 'u-habit',
        date: targetDate,
        category: 'habit',
        isUnplanned: true,
        title: '晚间临时冥想放松',
        planStart: '',
        planMinutes: 0,
        actualStart: '21:30',
        actualMinutes: 15,
        status: 'done',
      }),
      makeTask({
        id: 'other-day-unplanned',
        date: otherDate,
        category: 'work',
        isUnplanned: true,
        title: '昨日临时会议',
        planStart: '',
        planMinutes: 0,
        actualStart: '10:00',
        actualMinutes: 30,
        status: 'done',
      }),
    ]

    it('1. returns only task.isUnplanned === true tasks for filter === "unplanned" on the given date (consistent across day & week views) and sorts ascending by planStart || actualStart', () => {
      const unplannedToday = filterTasks(sampleTasks, targetDate, 'unplanned')
      expect(unplannedToday.map((t) => t.id)).toEqual(['u-mid', 'u-habit'])
      expect(unplannedToday.every((t) => t.isUnplanned === true)).toBe(true)

      const unplannedOtherDay = filterTasks(sampleTasks, otherDate, 'unplanned')
      expect(unplannedOtherDay.map((t) => t.id)).toEqual(['other-day-unplanned'])
    })

    it('filters "all", "work", and "habit" accurately and sorts ascending without mutating original array', () => {
      const snapshotIds = sampleTasks.map((t) => t.id)

      const allToday = filterTasks(sampleTasks, targetDate, 'all')
      expect(allToday.map((t) => t.id)).toEqual(['h-early', 'u-mid', 'w-late', 'u-habit'])

      const workToday = filterTasks(sampleTasks, targetDate, 'work')
      expect(workToday.map((t) => t.id)).toEqual(['u-mid', 'w-late'])

      const habitToday = filterTasks(sampleTasks, targetDate, 'habit')
      expect(habitToday.map((t) => t.id)).toEqual(['h-early', 'u-habit'])

      // Does not mutate input
      expect(sampleTasks.map((t) => t.id)).toEqual(snapshotIds)

      // Type check coverage for GanttFilter union
      const filters: GanttFilter[] = ['all', 'work', 'habit', 'unplanned']
      expect(filters).toHaveLength(4)
    })
  })

  describe('calcCreateRangeFromPointer', () => {
    it('2. supports right-to-left reverse drag selection (Math.min start, Math.max(15, diff) duration) and defaults to 45m on unmoved click', () => {
      // Single click without drag -> 45 minutes from anchor
      expect(
        calcCreateRangeFromPointer(
          timeToOffsetMins('10:00'),
          timeToOffsetMins('10:00'),
          false
        )
      ).toEqual({
        startTime: '10:00',
        minutes: 45,
      })

      // Left-to-right drag: 09:00 -> 11:15 (135m)
      expect(
        calcCreateRangeFromPointer(
          timeToOffsetMins('09:00'),
          timeToOffsetMins('11:15'),
          true
        )
      ).toEqual({
        startTime: '09:00',
        minutes: 135,
      })

      // Right-to-left reverse drag: 14:30 -> 12:45 (105m starting at 12:45)
      expect(
        calcCreateRangeFromPointer(
          timeToOffsetMins('14:30'),
          timeToOffsetMins('12:45'),
          true
        )
      ).toEqual({
        startTime: '12:45',
        minutes: 105,
      })

      // Minimal drag where start === end enforces minimum 15m
      expect(
        calcCreateRangeFromPointer(
          timeToOffsetMins('16:00'),
          timeToOffsetMins('16:00'),
          true
        )
      ).toEqual({
        startTime: '16:00',
        minutes: 15,
      })

      // Clamps safely near 24:00 boundary on single click
      expect(
        calcCreateRangeFromPointer(
          timeToOffsetMins('23:30'),
          timeToOffsetMins('23:30'),
          false
        )
      ).toEqual({
        startTime: '23:30',
        minutes: 30,
      })
    })
  })

  describe('calcHourWidthPx', () => {
    it('3. returns 68 for calcHourWidthPx(1240, 288) so 14 hours fill viewport, and floors at 66px on narrow screens', () => {
      expect(calcHourWidthPx(1240, 288)).toBe(68)
      expect(calcHourWidthPx(1240)).toBe(68)
      expect(calcHourWidthPx(1520, 288)).toBe(88)
      expect(calcHourWidthPx(900, 288)).toBe(66)
      expect(calcHourWidthPx(375, 288)).toBe(66)
    })
  })
})
