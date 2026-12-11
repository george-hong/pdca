'use client'

import { filterTasks, type GanttFilter } from '@/components/gantt/gantt-helpers'
import { getRecentDays } from '@/lib/date'
import type { PdcaTask } from '@/types/pdca'

export interface WeekGanttGridProps {
  currentDate: string
  tasks: PdcaTask[]
  filter: GanttFilter
  onSelectDate: (date: string) => void
}

export function WeekGanttGrid({
  currentDate,
  tasks,
  filter,
  onSelectDate,
}: WeekGanttGridProps) {
  const days = getRecentDays(currentDate, 7)

  return (
    <div className="min-w-[820px] border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex border-b border-slate-200 bg-slate-50">
        <div className="w-44 shrink-0 px-3 py-2 text-xs font-semibold text-slate-600">
          日期概览（点击跳转）
        </div>
        <div className="flex-1 flex">
          {days.map((day) => {
            const isCurrent = day === currentDate
            return (
              <div
                key={day}
                className={`flex-1 text-center py-2 text-xs font-semibold border-l border-slate-200 ${
                  isCurrent ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'
                }`}
              >
                {day.slice(5)}
              </div>
            )
          })}
        </div>
      </div>

      <div>
        {days.map((day) => {
          const dayTasks = filterTasks(tasks, day, filter)
          const planMins = dayTasks.reduce(
            (sum, item) => sum + (Number(item.planMinutes) || 0),
            0
          )
          const actualMins = dayTasks.reduce(
            (sum, item) => sum + (Number(item.actualMinutes) || 0),
            0
          )
          const doneCount = dayTasks.filter((item) => item.status === 'done').length

          return (
            <div key={day} className="flex border-b border-slate-100 hover:bg-slate-50/60">
              <div className="w-44 shrink-0 p-2.5 border-r border-slate-200 flex flex-col justify-center">
                <button
                  type="button"
                  data-jump-date={day}
                  onClick={() => onSelectDate(day)}
                  className={`text-left text-xs font-bold ${
                    day === currentDate ? 'text-indigo-600' : 'text-slate-800'
                  } hover:underline`}
                >
                  {day}
                </button>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  完成 {doneCount}/{dayTasks.length} · P:{(planMins / 60).toFixed(1)}h / D:
                  {(actualMins / 60).toFixed(1)}h
                </div>
              </div>

              <div className="flex-1 grid grid-cols-7">
                {days.map((colDate) => {
                  const isTargetCol = colDate === day
                  return (
                    <div
                      key={colDate}
                      className={`p-1.5 border-l border-slate-100 ${
                        isTargetCol ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      {isTargetCol &&
                        (dayTasks.length > 0 ? (
                          dayTasks.map((task) => {
                            const isDone = task.status === 'done'
                            const pillCls = task.isUnplanned
                              ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                              : isDone
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200'

                            return (
                              <button
                                key={task.id}
                                type="button"
                                data-jump-date={day}
                                onClick={() => onSelectDate(day)}
                                className={`w-full text-left px-2 py-1 rounded-md text-[11px] truncate mb-1 transition ${pillCls}`}
                                title={task.title}
                              >
                                {isDone ? '✓ ' : '• '}
                                {task.title}
                              </button>
                            )
                          })
                        ) : (
                          <span className="text-[10px] text-slate-300">无任务</span>
                        ))}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default WeekGanttGrid
