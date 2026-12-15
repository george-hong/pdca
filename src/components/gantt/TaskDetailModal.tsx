'use client'

import { Loader2, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AddTaskInput, TaskPatchPayload } from '@/hooks/useWorkspace'
import { TOTAL_DAY_MINS } from '@/lib/date'
import type { PdcaTask, TaskCategory, TaskStatus } from '@/types/pdca'

export type TaskModalState =
  | { mode: 'closed' }
  | {
      mode: 'create'
      startTime: string
      minutes: number
      isUnplanned: boolean
    }
  | {
      mode: 'edit'
      task: PdcaTask
    }

export interface TaskDetailModalProps {
  modalState: TaskModalState
  currentDate: string
  onClose: () => void
  onCreateTask: (input: AddTaskInput) => Promise<PdcaTask | null>
  onUpdateTask: (
    id: string,
    patch: TaskPatchPayload,
    successMessage?: string
  ) => Promise<PdcaTask | null>
  onDeleteTask: (id: string) => Promise<boolean>
}

function parseTaskStatus(value: string): TaskStatus {
  if (
    value === 'planned' ||
    value === 'in_progress' ||
    value === 'done' ||
    value === 'deferred'
  ) {
    return value
  }
  return 'planned'
}

interface ModalFormValues {
  title: string
  category: TaskCategory
  status: TaskStatus
  isUnplanned: boolean
  planStart: string
  planMinutes: string
  planNote: string
  actualStart: string
  actualMinutes: string
  actualNote: string
  checkReason: string
}

function deriveModalFormValues(modalState: TaskModalState): ModalFormValues {
  if (modalState.mode === 'create') {
    const unplanned = modalState.isUnplanned
    return {
      title: '',
      category: 'work',
      isUnplanned: unplanned,
      status: unplanned ? 'done' : 'planned',
      planStart: unplanned ? '' : modalState.startTime || '09:00',
      planMinutes: String(unplanned ? 0 : modalState.minutes || 45),
      planNote: '',
      actualStart: unplanned ? modalState.startTime || '09:00' : '',
      actualMinutes: String(unplanned ? modalState.minutes || 45 : 0),
      actualNote: '',
      checkReason: '',
    }
  }

  if (modalState.mode === 'edit') {
    const { task } = modalState
    const unplanned = Boolean(task.isUnplanned)
    return {
      title: task.title,
      category: task.category,
      isUnplanned: unplanned,
      status: task.status,
      planStart: task.planStart || (unplanned ? '' : '09:00'),
      planMinutes: String(task.planMinutes || 0),
      planNote: task.planNote || '',
      actualStart:
        task.actualStart || (task.actualMinutes > 0 ? task.planStart || '09:00' : ''),
      actualMinutes: String(task.actualMinutes || 0),
      actualNote: task.actualNote || '',
      checkReason: task.checkReason || '',
    }
  }

  return {
    title: '',
    category: 'work',
    status: 'planned',
    isUnplanned: false,
    planStart: '09:00',
    planMinutes: '45',
    planNote: '',
    actualStart: '',
    actualMinutes: '0',
    actualNote: '',
    checkReason: '',
  }
}

export function TaskDetailModal({
  modalState,
  currentDate,
  onClose,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}: TaskDetailModalProps) {
  const initialValues = deriveModalFormValues(modalState)
  const [title, setTitle] = useState<string>(initialValues.title)
  const [category, setCategory] = useState<TaskCategory>(initialValues.category)
  const [status, setStatus] = useState<TaskStatus>(initialValues.status)
  const [isUnplanned, setIsUnplanned] = useState<boolean>(initialValues.isUnplanned)
  const [planStart, setPlanStart] = useState<string>(initialValues.planStart)
  const [planMinutes, setPlanMinutes] = useState<string>(initialValues.planMinutes)
  const [planNote, setPlanNote] = useState<string>(initialValues.planNote)
  const [actualStart, setActualStart] = useState<string>(initialValues.actualStart)
  const [actualMinutes, setActualMinutes] = useState<string>(initialValues.actualMinutes)
  const [actualNote, setActualNote] = useState<string>(initialValues.actualNote)
  const [checkReason, setCheckReason] = useState<string>(initialValues.checkReason)
  const [saving, setSaving] = useState<boolean>(false)

  const titleInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (modalState.mode === 'closed') {
      return
    }

    const next = deriveModalFormValues(modalState)
    setTitle(next.title)
    setCategory(next.category)
    setIsUnplanned(next.isUnplanned)
    setStatus(next.status)
    setPlanStart(next.planStart)
    setPlanMinutes(next.planMinutes)
    setPlanNote(next.planNote)
    setActualStart(next.actualStart)
    setActualMinutes(next.actualMinutes)
    setActualNote(next.actualNote)
    setCheckReason(next.checkReason)

    if (modalState.mode === 'create') {
      const timer = setTimeout(() => {
        titleInputRef.current?.focus()
      }, 50)
      return () => {
        clearTimeout(timer)
      }
    }
  }, [modalState])

  useEffect(() => {
    if (modalState.mode === 'closed') {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [modalState.mode, saving, onClose])

  if (modalState.mode === 'closed') {
    return null
  }

  const handleToggleUnplanned = (checked: boolean) => {
    setIsUnplanned(checked)
    if (checked) {
      if (!actualStart) {
        setActualStart(planStart || '09:00')
      }
      if ((Number(actualMinutes) || 0) <= 0) {
        setActualMinutes(String(Math.max(15, Number(planMinutes) || 45)))
      }
    } else {
      if (!planStart) {
        setPlanStart(actualStart || '09:00')
      }
      if ((Number(planMinutes) || 0) <= 0) {
        setPlanMinutes(String(Math.max(15, Number(actualMinutes) || 45)))
      }
    }
  }

  const handleSyncPlanToDo = () => {
    setActualStart(planStart || '09:00')
    setActualMinutes(planMinutes || '0')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle || saving) {
      return
    }

    let nextPlanStart: string
    let nextPlanMinutes: number
    let nextPlanNote: string
    let nextActualStart: string
    let nextActualMinutes: number

    if (isUnplanned) {
      nextPlanStart = ''
      nextPlanMinutes = 0
      nextPlanNote = ''
      nextActualStart = actualStart || '09:00'
      nextActualMinutes = Math.max(
        15,
        Math.min(TOTAL_DAY_MINS, Math.round(Number(actualMinutes) || 30))
      )
    } else {
      nextPlanStart = planStart || '09:00'
      nextPlanMinutes = Math.max(
        15,
        Math.min(TOTAL_DAY_MINS, Math.round(Number(planMinutes) || 30))
      )
      nextPlanNote = planNote.trim()
      nextActualMinutes = Math.max(
        0,
        Math.min(TOTAL_DAY_MINS, Math.round(Number(actualMinutes) || 0))
      )
      nextActualStart =
        nextActualMinutes > 0 ? actualStart || nextPlanStart : ''
    }

    const trimmedActualNote = actualNote.trim()
    const trimmedCheckReason = checkReason.trim()

    setSaving(true)
    try {
      if (modalState.mode === 'create') {
        const created = await onCreateTask({
          date: currentDate,
          title: trimmedTitle,
          category,
          status,
          isUnplanned,
          planStart: nextPlanStart,
          planMinutes: nextPlanMinutes,
          planNote: nextPlanNote,
          actualStart: nextActualStart,
          actualMinutes: nextActualMinutes,
          actualNote: trimmedActualNote,
          checkReason: trimmedCheckReason,
        })
        if (created) {
          onClose()
        }
      } else {
        const updated = await onUpdateTask(
          modalState.task.id,
          {
            title: trimmedTitle,
            category,
            status,
            isUnplanned,
            planStart: nextPlanStart,
            planMinutes: nextPlanMinutes,
            planNote: nextPlanNote,
            actualStart: nextActualStart,
            actualMinutes: nextActualMinutes,
            actualNote: trimmedActualNote,
            checkReason: trimmedCheckReason,
          },
          '已保存任务详情'
        )
        if (updated) {
          onClose()
        }
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (modalState.mode !== 'edit' || saving) {
      return
    }
    setSaving(true)
    try {
      const deleted = await onDeleteTask(modalState.task.id)
      if (deleted) {
        onClose()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      id="task-modal"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (!saving) {
          onClose()
        }
      }}
      className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-indigo-100 text-indigo-700">
              PDCA 详情
            </span>
            <h3 className="text-base font-bold text-slate-900">
              {modalState.mode === 'create'
                ? '新建计划与实际执行记录'
                : '编辑计划与实际执行记录'}
            </h3>
          </div>
          <button
            id="close-task-modal-btn"
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-50"
            aria-label="关闭弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          id="edit-task-form"
          onSubmit={(e) => {
            void handleSubmit(e)
          }}
          className="space-y-3.5"
        >
          <div>
            <label
              htmlFor="edit-task-title"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              任务名称
            </label>
            <input
              ref={titleInputRef}
              id="edit-task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="请输入任务或习惯名称..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-task-category"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                分类
              </label>
              <select
                id="edit-task-category"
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
              <label
                htmlFor="edit-task-status"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                执行状态
              </label>
              <select
                id="edit-task-status"
                value={status}
                onChange={(e) => setStatus(parseTaskStatus(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="planned">计划中</option>
                <option value="in_progress">进行中</option>
                <option value="done">已完成</option>
                <option value="deferred">已顺延</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50/70 border border-rose-200 cursor-pointer select-none">
            <input
              id="edit-task-unplanned"
              type="checkbox"
              checked={isUnplanned}
              onChange={(e) => handleToggleUnplanned(e.target.checked)}
              className="rounded text-rose-600 focus:ring-rose-500"
            />
            <span className="text-xs font-semibold text-rose-800">
              这是计划外临时插入的工作（无 Plan，仅记录实际 Do）
            </span>
          </label>

          <div
            id="edit-plan-section"
            className={`p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-2 transition ${
              isUnplanned ? 'opacity-40 pointer-events-none' : ''
            }`}
          >
            <div className="text-xs font-bold text-indigo-800">Plan（计划时段）</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-plan-start"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  计划开始时间
                </label>
                <input
                  id="edit-plan-start"
                  type="time"
                  disabled={isUnplanned}
                  value={planStart}
                  onChange={(e) => setPlanStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-plan-minutes"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  计划时长（分钟）
                </label>
                <input
                  id="edit-plan-minutes"
                  type="number"
                  min={0}
                  max={TOTAL_DAY_MINS}
                  step={5}
                  disabled={isUnplanned}
                  value={planMinutes}
                  onChange={(e) => setPlanMinutes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
            <input
              id="edit-plan-note"
              type="text"
              disabled={isUnplanned}
              value={planNote}
              onChange={(e) => setPlanNote(e.target.value)}
              placeholder="预期产出 / 计划备注"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-800">Do（实际执行时段）</span>
              <button
                type="button"
                id="sync-plan-to-do-btn"
                onClick={handleSyncPlanToDo}
                className="text-[11px] font-medium text-emerald-700 hover:underline"
              >
                按计划时间填充
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-actual-start"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  实际开始时间
                </label>
                <input
                  id="edit-actual-start"
                  type="time"
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-actual-minutes"
                  className="block text-[11px] text-slate-600 mb-1"
                >
                  实际时长（分钟）
                </label>
                <input
                  id="edit-actual-minutes"
                  type="number"
                  min={0}
                  max={TOTAL_DAY_MINS}
                  step={5}
                  value={actualMinutes}
                  onChange={(e) => setActualMinutes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
            <input
              id="edit-actual-note"
              type="text"
              value={actualNote}
              onChange={(e) => setActualNote(e.target.value)}
              placeholder="实际完成情况记录"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="edit-check-reason"
              className="block text-xs font-semibold text-amber-800 mb-1"
            >
              Check（偏差原因 / 卡点说明）
            </label>
            <input
              id="edit-check-reason"
              type="text"
              value={checkReason}
              onChange={(e) => setCheckReason(e.target.value)}
              placeholder="例如：临时会议占用、需求理解偏差等（可选）"
              className="w-full px-3 py-2 text-xs bg-amber-50/40 border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            {modalState.mode === 'edit' ? (
              <button
                type="button"
                id="modal-delete-task-btn"
                disabled={saving}
                onClick={() => {
                  void handleDelete()
                }}
                className="px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-xl transition flex items-center gap-1 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除任务</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                id="modal-cancel-btn"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-xl transition inline-flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>保存修改</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default TaskDetailModal
