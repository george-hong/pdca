import {
  DEFAULT_VIEW_HOURS,
  TOTAL_DAY_MINS,
  offsetMinsToTime,
  timeToOffsetMins,
} from '@/lib/date'
import type { PdcaTask, TaskStatus } from '@/types/pdca'

export type GanttFilter = 'all' | 'work' | 'habit' | 'unplanned'
export type GanttMode = 'day' | 'week'
export type CreateTrackType = 'plan' | 'unplanned'

export const GANTT_LEFT_COL_PX = 288
export const GANTT_MIN_HOUR_PX = 66
export const GANTT_FALLBACK_CONTAINER_PX = 1240

const STEP_MINS = 15
const DEFAULT_CLICK_CREATE_MINS = 45

export const STATUS_BADGE_MAP: Record<TaskStatus, { label: string; cls: string }> = {
  planned: { label: '计划中', cls: 'bg-slate-100 text-slate-700' },
  in_progress: { label: '进行中', cls: 'bg-amber-100 text-amber-700' },
  done: { label: '已完成', cls: 'bg-emerald-100 text-emerald-700' },
  deferred: { label: '已顺延', cls: 'bg-rose-100 text-rose-700' },
}

export function filterTasks(
  tasks: PdcaTask[],
  date: string,
  filter: GanttFilter
): PdcaTask[] {
  return tasks
    .filter((task) => {
      if (task.date !== date) {
        return false
      }
      if (filter === 'all') {
        return true
      }
      if (filter === 'unplanned') {
        return task.isUnplanned === true
      }
      return task.category === filter
    })
    .sort(
      (a, b) =>
        timeToOffsetMins(a.planStart || a.actualStart) -
        timeToOffsetMins(b.planStart || b.actualStart)
    )
}

export function calcHourWidthPx(
  containerWidth: number,
  leftColPx: number = GANTT_LEFT_COL_PX
): number {
  const visibleWidth = Number.isFinite(containerWidth) ? containerWidth : 0
  return Math.max(
    GANTT_MIN_HOUR_PX,
    Math.floor((visibleWidth - leftColPx) / DEFAULT_VIEW_HOURS)
  )
}

export function calcCreateRangeFromPointer(
  anchorOffset: number,
  currentOffset: number,
  moved: boolean
): { startTime: string; minutes: number } {
  const snappedAnchor = Math.round(anchorOffset / STEP_MINS) * STEP_MINS

  if (!moved) {
    const startOff = Math.max(0, Math.min(TOTAL_DAY_MINS - STEP_MINS, snappedAnchor))
    const minutes = Math.max(
      STEP_MINS,
      Math.min(DEFAULT_CLICK_CREATE_MINS, TOTAL_DAY_MINS - startOff)
    )
    return {
      startTime: offsetMinsToTime(startOff),
      minutes,
    }
  }

  const clampedAnchor = Math.max(0, Math.min(TOTAL_DAY_MINS, snappedAnchor))
  const snappedCurrent = Math.max(
    0,
    Math.min(TOTAL_DAY_MINS, Math.round(currentOffset / STEP_MINS) * STEP_MINS)
  )
  const rawStart = Math.min(clampedAnchor, snappedCurrent)
  const rawEnd = Math.max(clampedAnchor, snappedCurrent)
  const startOff = Math.max(0, Math.min(TOTAL_DAY_MINS - STEP_MINS, rawStart))
  const endOff = Math.max(startOff + STEP_MINS, Math.min(TOTAL_DAY_MINS, rawEnd))

  return {
    startTime: offsetMinsToTime(startOff),
    minutes: endOff - startOff,
  }
}

export function pointerXToOffsetMins(
  clientX: number,
  trackLeft: number,
  trackWidth: number
): number {
  if (trackWidth <= 0) {
    return 0
  }
  return ((clientX - trackLeft) / trackWidth) * TOTAL_DAY_MINS
}
