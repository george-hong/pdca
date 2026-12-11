import { addDays } from '@/lib/date'
import type { DailyReview, PdcaHabit, PdcaTask, TaskStatus } from '@/types/pdca'

export interface DayKpis {
  completionPct: number
  donePlannedCount: number
  plannedCount: number
  unplannedCount: number
  planMins: number
  actualMins: number
  unplannedMins: number
  diffMins: number
  habitDoneCount: number
  habitTotalCount: number
  habitPct: number
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  planned: '计划中',
  in_progress: '进行中',
  done: '已完成',
  deferred: '已顺延',
}

export function computeDayKpis(
  dayTasks: PdcaTask[],
  habits: PdcaHabit[],
  date: string
): DayKpis {
  const plannedTasks = dayTasks.filter((t) => !t.isUnplanned)
  const unplannedTasks = dayTasks.filter((t) => Boolean(t.isUnplanned))

  const plannedCount = plannedTasks.length
  const unplannedCount = unplannedTasks.length
  const donePlannedCount = plannedTasks.filter((t) => t.status === 'done').length
  const completionPct =
    plannedCount > 0 ? Math.round((donePlannedCount / plannedCount) * 100) : 0

  const planMins = plannedTasks.reduce((sum, t) => sum + (Number(t.planMinutes) || 0), 0)
  const actualMins = dayTasks.reduce((sum, t) => sum + (Number(t.actualMinutes) || 0), 0)
  const unplannedMins = unplannedTasks.reduce(
    (sum, t) => sum + (Number(t.actualMinutes) || 0),
    0
  )
  const diffMins = actualMins - planMins

  const habitTotalCount = habits.length
  const habitDoneCount = habits.filter((h) => Boolean(h.logs?.[date]?.done)).length
  const habitPct =
    habitTotalCount > 0 ? Math.round((habitDoneCount / habitTotalCount) * 100) : 0

  return {
    completionPct,
    donePlannedCount,
    plannedCount,
    unplannedCount,
    planMins,
    actualMins,
    unplannedMins,
    diffMins,
    habitDoneCount,
    habitTotalCount,
    habitPct,
  }
}

export function computeHabitStreak(habit: PdcaHabit, currentDate: string): number {
  let streak = 0
  for (let i = 0; i >= -30; i--) {
    const checkDate = addDays(currentDate, i)
    if (habit.logs?.[checkDate]?.done) {
      streak++
    } else if (i === 0) {
      continue
    } else {
      break
    }
  }
  return streak
}

export function buildMarkdownReport(
  date: string,
  dayTasks: PdcaTask[],
  habits: PdcaHabit[],
  review: DailyReview
): string {
  const plannedTasks = dayTasks.filter((t) => !t.isUnplanned)
  const unplannedTasks = dayTasks.filter((t) => Boolean(t.isUnplanned))

  const lines: string[] = [
    `# 个人 PDCA 工作与习惯总结（${date}）`,
    '',
    '## 1. 计划内执行（Plan vs Do）',
    ...(plannedTasks.length > 0
      ? plannedTasks.map((t) => {
          const statusLabel = STATUS_LABELS[t.status] ?? STATUS_LABELS.planned
          const noteSegment = t.actualNote ? `｜记录：${t.actualNote}` : ''
          const reasonSegment = t.checkReason ? `｜偏差原因：${t.checkReason}` : ''
          return `- [${t.status === 'done' ? 'x' : ' '}] **${t.title}**（${statusLabel}）｜计划 ${t.planStart || '--'} (${t.planMinutes}m) / 实际 ${t.actualStart || '--'} (${t.actualMinutes || 0}m)${noteSegment}${reasonSegment}`
        })
      : ['- 无计划内事项']),
    '',
    '## 2. 计划外插入事项（Unplanned Do）',
    ...(unplannedTasks.length > 0
      ? unplannedTasks.map((t) => {
          const noteSegment = t.actualNote ? `｜记录：${t.actualNote}` : ''
          const reasonSegment = t.checkReason ? `｜影响说明：${t.checkReason}` : ''
          return `- [${t.status === 'done' ? 'x' : ' '}] **${t.title}**｜实际 ${t.actualStart || '--'} (${t.actualMinutes || 0}m)${noteSegment}${reasonSegment}`
        })
      : ['- 无计划外插入事项']),
    '',
    '## 3. 习惯打卡情况',
    ...(habits.length > 0
      ? habits.map((h) => {
          const done = Boolean(h.logs?.[date]?.done)
          return `- [${done ? 'x' : ' '}] ${h.name}（目标 ${h.targetMinutes}m）`
        })
      : ['- 暂无习惯项']),
    '',
    '## 4. Check & Act（复盘与改进）',
    `- **关键成果**：${review.wins || '（待补充）'}`,
    `- **卡点与偏差**：${review.blockers || '（待补充）'}`,
    `- **下一步改进**：${review.actNext || '（待补充）'}`,
  ]

  return lines.join('\n')
}
