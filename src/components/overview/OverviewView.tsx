'use client'

import { Clock, Flame, Sparkles, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { STATUS_BADGE_MAP } from '@/components/gantt/gantt-helpers'
import { ReportModal } from '@/components/overview/ReportModal'
import { buildMarkdownReport, computeDayKpis, type DayKpis } from '@/lib/pdca-metrics'
import type { DailyReview, PdcaHabit, PdcaTask } from '@/types/pdca'

export interface OverviewViewProps {
  currentDate: string
  tasks: PdcaTask[]
  habits: PdcaHabit[]
  review: DailyReview
  onDeferUnfinished: (date?: string) => Promise<number>
  onShowToast: (message: string) => void
}

export function formatHoursDiffDisplay(kpis: Pick<DayKpis, 'diffMins' | 'unplannedMins'>): {
  text: string
  className: string
} {
  const unplannedNote = kpis.unplannedMins > 0 ? `（含计划外 ${kpis.unplannedMins}m）` : ''
  if (kpis.diffMins > 0) {
    return {
      text: `实际超出计划 +${kpis.diffMins}m${unplannedNote}`,
      className: 'text-xs mt-1 text-amber-600',
    }
  }
  if (kpis.diffMins < 0) {
    return {
      text: `比计划节省 ${Math.abs(kpis.diffMins)}m${unplannedNote}`,
      className: 'text-xs mt-1 text-emerald-600',
    }
  }
  return {
    text: `与计划耗时一致${unplannedNote}`,
    className: 'text-xs mt-1 text-slate-400',
  }
}

export function OverviewView({
  currentDate,
  tasks,
  habits,
  review,
  onDeferUnfinished,
  onShowToast,
}: OverviewViewProps) {
  const [reportOpen, setReportOpen] = useState<boolean>(false)
  const [isDeferring, setIsDeferring] = useState<boolean>(false)

  const dayTasks = useMemo(
    () => tasks.filter((task) => task.date === currentDate),
    [tasks, currentDate]
  )

  const kpis = useMemo(
    () => computeDayKpis(dayTasks, habits, currentDate),
    [dayTasks, habits, currentDate]
  )

  const hoursDiff = useMemo(() => formatHoursDiffDisplay(kpis), [kpis])

  const reportMarkdown = useMemo(() => {
    if (!reportOpen) {
      return ''
    }
    return buildMarkdownReport(currentDate, dayTasks, habits, review)
  }, [reportOpen, currentDate, dayTasks, habits, review])

  const handleDeferClick = async () => {
    if (isDeferring) {
      return
    }
    setIsDeferring(true)
    try {
      await onDeferUnfinished(currentDate)
    } finally {
      setIsDeferring(false)
    }
  }

  return (
    <section id="view-overview" className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: 当日计划完成率 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 card-hover">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>当日计划完成率</span>
            <Target className="w-4 h-4 text-indigo-500" />
          </div>
          <div id="kpi-completion" className="text-3xl font-bold text-slate-900">
            {kpis.completionPct}%
          </div>
          <div id="kpi-completion-sub" className="text-xs text-slate-400 mt-1">
            计划内 {kpis.donePlannedCount}/{kpis.plannedCount} 完成 · 计划外 {kpis.unplannedCount} 项
          </div>
        </div>

        {/* KPI 2: 计划 vs 实际耗时 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 card-hover">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>计划 vs 实际耗时</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div id="kpi-hours" className="text-3xl font-bold text-slate-900">
            {(kpis.planMins / 60).toFixed(1)}h / {(kpis.actualMins / 60).toFixed(1)}h
          </div>
          <div id="kpi-hours-diff" className={hoursDiff.className}>
            {hoursDiff.text}
          </div>
        </div>

        {/* KPI 3: 今日习惯达成 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 card-hover">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>今日习惯达成</span>
            <Flame className="w-4 h-4 text-emerald-500" />
          </div>
          <div id="kpi-habits" className="text-3xl font-bold text-slate-900">
            {kpis.habitDoneCount} / {kpis.habitTotalCount}
          </div>
          <div id="kpi-habits-sub" className="text-xs text-slate-400 mt-1">
            {kpis.habitTotalCount > 0 ? `今日完成率 ${kpis.habitPct}%` : '暂无习惯项'}
          </div>
        </div>

        {/* KPI 4: 快捷操作 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 card-hover flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>快捷操作</span>
            <Sparkles className="w-4 h-4 text-violet-500" />
          </div>
          <div className="flex flex-col gap-2 mt-1">
            <button
              id="open-report-btn"
              type="button"
              onClick={() => setReportOpen(true)}
              className="w-full px-3 py-2 text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl transition"
            >
              生成复盘报告
            </button>
            <button
              id="defer-unfinished-btn"
              type="button"
              disabled={isDeferring}
              onClick={() => {
                void handleDeferClick()
              }}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition"
            >
              未完成顺延明日
            </button>
          </div>
        </div>
      </div>

      {/* 当日任务状态明细 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <h3 className="text-base font-bold text-slate-900 mb-3">当日任务状态明细</h3>
        <div
          id="overview-task-summary"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
        >
          {dayTasks.length === 0 ? (
            <div className="col-span-full text-sm text-slate-400 py-4 text-center">
              当日暂无任务记录
            </div>
          ) : (
            dayTasks.map((task) => {
              const badge = STATUS_BADGE_MAP[task.status] ?? STATUS_BADGE_MAP.planned
              return (
                <div
                  key={task.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <span className="text-xs text-slate-500">
                      P {task.planMinutes}m / D {task.actualMinutes || 0}m
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate">{task.title}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {task.actualNote || task.planNote || '暂无备注'}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        markdown={reportMarkdown}
        onClose={() => setReportOpen(false)}
        onToast={onShowToast}
      />
    </section>
  )
}

export default OverviewView
