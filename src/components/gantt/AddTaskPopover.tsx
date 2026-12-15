'use client'

import { Loader2, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AddTaskInput } from '@/hooks/useWorkspace'
import { TOTAL_DAY_MINS } from '@/lib/date'
import type { PdcaTask, TaskCategory } from '@/types/pdca'

export interface AddTaskPopoverProps {
  currentDate: string
  onAddTask: (input: AddTaskInput) => Promise<PdcaTask | null>
}

type AddFormMode = 'plan' | 'unplanned'

export function AddTaskPopover({ currentDate, onAddTask }: AddTaskPopoverProps) {
  const [open, setOpen] = useState<boolean>(false)
  const [mode, setMode] = useState<AddFormMode>('plan')
  const [title, setTitle] = useState<string>('')
  const [category, setCategory] = useState<TaskCategory>('work')
  const [startTime, setStartTime] = useState<string>('14:00')
  const [minutes, setMinutes] = useState<string>('60')
  const [note, setNote] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)

  const anchorRef = useRef<HTMLDivElement | null>(null)
  const titleInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    const timer = setTimeout(() => {
      titleInputRef.current?.focus()
    }, 40)
    return () => {
      clearTimeout(timer)
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }

    const handleDocumentMouseDown = (event: MouseEvent) => {
      const anchor = anchorRef.current
      if (anchor && event.target instanceof Node && !anchor.contains(event.target)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleDocumentMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle || submitting) {
      return
    }

    const parsedMins = Math.round(Number(minutes) || 45)
    const safeMinutes = Math.max(15, Math.min(TOTAL_DAY_MINS, parsedMins))
    const safeStart = startTime || '14:00'
    const trimmedNote = note.trim()

    setSubmitting(true)
    try {
      const created = await onAddTask(
        mode === 'unplanned'
          ? {
              date: currentDate,
              category,
              isUnplanned: true,
              title: trimmedTitle,
              planStart: '',
              planMinutes: 0,
              actualStart: safeStart,
              actualMinutes: safeMinutes,
              status: 'done',
              planNote: '',
              actualNote: trimmedNote,
              checkReason: '',
            }
          : {
              date: currentDate,
              category,
              isUnplanned: false,
              title: trimmedTitle,
              planStart: safeStart,
              planMinutes: safeMinutes,
              actualStart: '',
              actualMinutes: 0,
              status: 'planned',
              planNote: trimmedNote,
              actualNote: '',
              checkReason: '',
            }
      )

      if (created) {
        setTitle('')
        setNote('')
        setOpen(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative" id="add-card-anchor" ref={anchorRef}>
      <button
        id="toggle-add-card-btn"
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm transition inline-flex items-center gap-1.5"
      >
        <Plus className="w-4 h-4" />
        <span>新增任务</span>
      </button>

      {open && (
        <div
          id="add-task-card"
          className="absolute right-0 top-11 z-40 w-[340px] sm:w-[400px] bg-white rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                id="add-mode-plan"
                onClick={() => setMode('plan')}
                className={
                  mode === 'plan'
                    ? 'px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold transition'
                    : 'px-2.5 py-1 rounded-md text-slate-600 hover:text-slate-900 font-medium transition'
                }
              >
                计划内 Plan
              </button>
              <button
                type="button"
                id="add-mode-unplanned"
                onClick={() => setMode('unplanned')}
                className={
                  mode === 'unplanned'
                    ? 'px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold transition'
                    : 'px-2.5 py-1 rounded-md text-slate-600 hover:text-slate-900 font-medium transition'
                }
              >
                计划外 Do
              </button>
            </div>
            <button
              type="button"
              id="close-add-card-btn"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition"
              title="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            id="add-task-form"
            onSubmit={(e) => {
              void handleSubmit(e)
            }}
            className="space-y-3"
          >
            <div>
              <div id="add-form-heading" className="text-xs font-semibold text-slate-700 mb-1.5">
                {mode === 'plan'
                  ? '排期新增任务或习惯'
                  : '直接记录计划外实际事项（临时插单 / 突发工作）'}
              </div>
              <input
                ref={titleInputRef}
                id="new-task-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="输入任务或习惯内容，例如：核心模块开发 / 英文阅读..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="new-task-category"
                  className="block text-[11px] text-slate-500 mb-1"
                >
                  任务分类
                </label>
                <select
                  id="new-task-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value === 'habit' ? 'habit' : 'work')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="work">工作任务</option>
                  <option value="habit">个人习惯</option>
                </select>
              </div>
              <div>
                <label htmlFor="new-task-start" className="block text-[11px] text-slate-500 mb-1">
                  开始时间
                </label>
                <input
                  id="new-task-start"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="new-task-minutes"
                  className="block text-[11px] text-slate-500 mb-1"
                >
                  时长（分钟）
                </label>
                <div className="relative">
                  <input
                    id="new-task-minutes"
                    type="number"
                    min={15}
                    max={TOTAL_DAY_MINS}
                    step={15}
                    required
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="w-full px-3 py-2 pr-12 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-400 pointer-events-none">分钟</span>
                </div>
              </div>
              <div>
                <label htmlFor="new-task-note" className="block text-[11px] text-slate-500 mb-1">
                  备注说明
                </label>
                <input
                  id="new-task-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={mode === 'plan' ? '预期产出（可选）' : '实际结果/原因'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              id="add-task-submit-btn"
              type="submit"
              disabled={submitting}
              className={
                mode === 'plan'
                  ? 'w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm'
                  : 'w-full py-2.5 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white text-sm font-semibold rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm'
              }
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>确认添加</span>
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

export default AddTaskPopover
