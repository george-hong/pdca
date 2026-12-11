export const TOTAL_DAY_MINS = 1440
export const DEFAULT_VIEW_START_HOUR = 7
export const DEFAULT_VIEW_HOURS = 14

const STEP_MINS = 15

export function formatLocalDate(d?: Date): string {
  const dt = d ?? new Date()
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + offset)
  return formatLocalDate(dt)
}

export function getRecentDays(endDate: string, count: number): string[] {
  if (count <= 0) return []
  const days: string[] = []
  for (let i = -(count - 1); i <= 0; i++) {
    days.push(addDays(endDate, i))
  }
  return days
}

export function timeToOffsetMins(timeStr: string): number {
  if (!timeStr || !timeStr.includes(':')) return 60
  const [h, m] = timeStr.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return 60
  return h * 60 + m
}

export function offsetMinsToTime(offset: number): string {
  const snapped = Math.round(offset / STEP_MINS) * STEP_MINS
  const clamped = Math.max(0, Math.min(TOTAL_DAY_MINS - STEP_MINS, snapped))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function addMinsToTime(timeStr: string, mins: number): string {
  const offset = timeToOffsetMins(timeStr) + mins
  const clamped = Math.max(0, Math.min(TOTAL_DAY_MINS, offset))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function clampMovedStart(
  origOffset: number,
  duration: number,
  deltaMins: number
): string {
  const safeDuration = Math.max(0, Math.min(TOTAL_DAY_MINS, duration))
  const maxStart = Math.max(
    0,
    Math.min(
      TOTAL_DAY_MINS - STEP_MINS,
      Math.floor((TOTAL_DAY_MINS - safeDuration) / STEP_MINS) * STEP_MINS
    )
  )
  const snapped = Math.round((origOffset + deltaMins) / STEP_MINS) * STEP_MINS
  const clamped = Math.max(0, Math.min(maxStart, snapped))
  return offsetMinsToTime(clamped)
}

export function clampResizedDuration(
  startOffset: number,
  origDuration: number,
  deltaMins: number
): number {
  const safeStart = Math.max(0, Math.min(TOTAL_DAY_MINS - STEP_MINS, startOffset))
  const maxDuration = Math.max(
    STEP_MINS,
    Math.floor((TOTAL_DAY_MINS - safeStart) / STEP_MINS) * STEP_MINS
  )
  const snapped = Math.round((origDuration + deltaMins) / STEP_MINS) * STEP_MINS
  return Math.max(STEP_MINS, Math.min(maxDuration, snapped))
}
