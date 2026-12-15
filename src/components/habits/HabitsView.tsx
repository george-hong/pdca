'use client'

import { Check, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { getRecentDays } from '@/lib/date'
import { computeHabitStreak } from '@/lib/pdca-metrics'
import type { PdcaHabit } from '@/types/pdca'

export interface HabitsViewProps {
  currentDate: string
  habits: PdcaHabit[]
  onAddHabit: (
    nameOrInput: string | { name: string; targetMinutes: number },
    targetMinutes?: number
  ) => Promise<PdcaHabit | null>
  onDeleteHabit: (id: string) => Promise<boolean>
  onToggleHabitLog: (habitId: string, date?: string) => Promise<boolean>
}

export function normalizeHabitTargetMinutes(raw: string | number): number {
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 30
  }
  return Math.max(5, Math.min(300, Math.round(parsed)))
}

export function HabitsView({
  currentDate,
  habits,
  onAddHabit,
  onDeleteHabit,
  onToggleHabitLog,
}: HabitsViewProps) {
  const [habitName, setHabitName] = useState<string>('')
  const [targetMinutesInput, setTargetMinutesInput] = useState<string>('30')
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  const recentDays = useMemo(() => getRecentDays(currentDate, 7), [currentDate])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) {
      return
    }
    const trimmedName = habitName.trim()
    if (!trimmedName) {
      return
    }
    const targetMinutes = normalizeHabitTargetMinutes(targetMinutesInput)
    setIsSubmitting(true)
    try {
      const created = await onAddHabit({ name: trimmedName, targetMinutes })
      if (created) {
        setHabitName('')
        setTargetMinutesInput('30')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section id="view-habits" className="space-y-5">
      <form
        id="add-habit-form"
        onSubmit={(e) => {
          void handleSubmit(e)
        }}
        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"
      >
        <div className="flex items-center gap-2 mb-3">
          <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-emerald-100 text-emerald-700">
            HABIT
          </span>
          <h2 className="text-sm font-semibold text-slate-800">新增每日习惯项</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            id="new-habit-name"
            type="text"
            required
            value={habitName}
            onChange={(e) => setHabitName(e.target.value)}
            placeholder="习惯名称，例如：早间复盘 / 英语阅读 / 运动 30 分钟"
            className="sm:col-span-6 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div className="sm:col-span-3 relative">
            <input
              id="new-habit-minutes"
              type="number"
              min={5}
              max={300}
              step={5}
              required
              value={targetMinutesInput}
              onChange={(e) => setTargetMinutesInput(e.target.value)}
              className="w-full px-3 py-2 pr-14 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <span className="absolute right-3 top-2.5 text-xs text-slate-400 pointer-events-none">目标分钟</span>
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="sm:col-span-3 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>添加习惯</span>
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">近 7 天习惯连续追踪</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              点击任意日期方块可切换打卡状态，支持记录实际投入时长
            </p>
          </div>
        </div>

        <div id="habit-table-container" className="overflow-x-auto">
          {habits.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              暂无习惯项，请在上方添加。
            </div>
          ) : (
            <table className="w-full min-w-[600px] text-left border-collapse">
              <thead>
                <tr className="text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">习惯项目</th>
                  {recentDays.map((day) => {
                    const shortDate = day.slice(5)
                    const isCurrent = day === currentDate
                    return (
                      <th
                        key={day}
                        className={`py-2 px-2 text-center text-xs font-medium ${
                          isCurrent ? 'text-indigo-600 font-bold' : 'text-slate-500'
                        }`}
                      >
                        {shortDate}
                      </th>
                    )
                  })}
                  <th className="py-2 px-3 text-center font-semibold">连续</th>
                  <th className="py-2 pl-2 text-right font-semibold">操作</th>
                </tr>
              </thead>
              <tbody>
                {habits.map((habit) => {
                  const streak = computeHabitStreak(habit, currentDate)
                  return (
                    <tr
                      key={habit.id}
                      className="border-t border-slate-100 hover:bg-slate-50/60"
                    >
                      <td className="py-3 pr-4">
                        <div className="text-sm font-semibold text-slate-800">{habit.name}</div>
                        <div className="text-xs text-slate-400">
                          每日目标 {habit.targetMinutes} 分钟
                        </div>
                      </td>

                      {recentDays.map((day) => {
                        const log = habit.logs?.[day]
                        const isDone = Boolean(log?.done)
                        return (
                          <td key={day} className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              data-habit-toggle={habit.id}
                              data-habit-date={day}
                              onClick={() => {
                                void onToggleHabitLog(habit.id, day)
                              }}
                              title={
                                isDone && log?.actualMinutes
                                  ? `${day}（已投入 ${log.actualMinutes}m）`
                                  : day
                              }
                              aria-label={`${habit.name} ${day} ${isDone ? '已打卡' : '未打卡'}`}
                              className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition ${
                                isDone
                                  ? 'bg-emerald-500 text-white shadow-sm hover:bg-emerald-600'
                                  : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                              }`}
                            >
                              {isDone ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                              )}
                            </button>
                          </td>
                        )
                      })}

                      <td className="py-3 px-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">
                          {streak} 天
                        </span>
                      </td>

                      <td className="py-3 pl-2 text-right">
                        <button
                          type="button"
                          data-delete-habit={habit.id}
                          onClick={() => {
                            void onDeleteHabit(habit.id)
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition"
                          title="删除习惯"
                          aria-label={`删除习惯 ${habit.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  )
}

export default HabitsView
