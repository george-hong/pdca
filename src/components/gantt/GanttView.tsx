'use client'

import { Loader2, LocateFixed } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { AddTaskPopover } from '@/components/gantt/AddTaskPopover'
import { DayGanttTimeline } from '@/components/gantt/DayGanttTimeline'
import {
  TaskDetailModal,
  type TaskModalState,
} from '@/components/gantt/TaskDetailModal'
import { WeekGanttGrid } from '@/components/gantt/WeekGanttGrid'
import {
  GANTT_FALLBACK_CONTAINER_PX,
  GANTT_LEFT_COL_PX,
  calcHourWidthPx,
  type GanttFilter,
  type GanttMode,
} from '@/components/gantt/gantt-helpers'
import type { AddTaskInput, TaskPatchPayload } from '@/hooks/useWorkspace'
import { DEFAULT_VIEW_START_HOUR } from '@/lib/date'
import type { PdcaTask } from '@/types/pdca'

export interface GanttViewProps {
  currentDate: string
  tasks: PdcaTask[]
  loading?: boolean
  onDateChange: (date: string) => void
  onAddTask: (input: AddTaskInput) => Promise<PdcaTask | null>
  onOptimisticTaskPatch: (id: string, patch: TaskPatchPayload) => void
  onCommitTaskPatch: (
    id: string,
    patch: TaskPatchPayload,
    successMessage?: string
  ) => Promise<PdcaTask | null>
  onDeleteTask: (id: string) => Promise<boolean>
}

const FILTER_OPTIONS: ReadonlyArray<{ key: GanttFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'work', label: '工作' },
  { key: 'habit', label: '习惯' },
  { key: 'unplanned', label: '计划外' },
]

export function GanttView({
  currentDate,
  tasks,
  loading = false,
  onDateChange,
  onAddTask,
  onOptimisticTaskPatch,
  onCommitTaskPatch,
  onDeleteTask,
}: GanttViewProps) {
  const [ganttMode, setGanttMode] = useState<GanttMode>('day')
  const [filter, setFilter] = useState<GanttFilter>('all')
  const [modalState, setModalState] = useState<TaskModalState>({ mode: 'closed' })

  const containerRef = useRef<HTMLDivElement | null>(null)
  const lastHourPxRef = useRef<number>(
    calcHourWidthPx(GANTT_FALLBACK_CONTAINER_PX, GANTT_LEFT_COL_PX)
  )

  const handleHourPxChange = useCallback((nextHourPx: number) => {
    lastHourPxRef.current = nextHourPx
  }, [])

  const scrollToDefaultDayWindow = useCallback((smooth: boolean) => {
    const container = containerRef.current
    if (!container) {
      return
    }
    const targetLeft = DEFAULT_VIEW_START_HOUR * lastHourPxRef.current
    if (smooth && typeof container.scrollTo === 'function') {
      container.scrollTo({ left: targetLeft, behavior: 'smooth' })
    } else {
      container.scrollLeft = targetLeft
    }
  }, [])

  const handleLocateDefaultWindow = () => {
    if (ganttMode !== 'day') {
      setGanttMode('day')
      return
    }
    scrollToDefaultDayWindow(true)
  }

  const handleSelectWeekDate = useCallback(
    (targetDate: string) => {
      onDateChange(targetDate)
      setGanttMode('day')
    },
    [onDateChange]
  )

  const handleEditTask = useCallback((task: PdcaTask) => {
    setModalState({ mode: 'edit', task })
  }, [])

  const handleRequestCreateTask = useCallback(
    (startTime: string, minutes: number, isUnplanned: boolean) => {
      setModalState({
        mode: 'create',
        startTime,
        minutes,
        isUnplanned,
      })
    },
    []
  )

  const handleCloseModal = useCallback(() => {
    setModalState({ mode: 'closed' })
  }, [])

  return (
    <section id="view-daily" className="space-y-3">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 relative">
        {/* 工具栏与图例 */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs">
              <button
                id="gantt-mode-day"
                type="button"
                onClick={() => setGanttMode('day')}
                className={
                  ganttMode === 'day'
                    ? 'gantt-mode-btn px-3 py-1.5 rounded-lg bg-white text-slate-900 font-semibold shadow-sm transition'
                    : 'gantt-mode-btn px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-medium transition'
                }
              >
                日时间轴甘特图
              </button>
              <button
                id="gantt-mode-week"
                type="button"
                onClick={() => setGanttMode('week')}
                className={
                  ganttMode === 'week'
                    ? 'gantt-mode-btn px-3 py-1.5 rounded-lg bg-white text-slate-900 font-semibold shadow-sm transition'
                    : 'gantt-mode-btn px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-medium transition'
                }
              >
                近 7 天周甘特图
              </button>
            </div>

            <div className="flex items-center gap-1 text-xs">
              {FILTER_OPTIONS.map(({ key, label }) => {
                const isActive = filter === key
                return (
                  <button
                    key={key}
                    type="button"
                    data-filter={key}
                    onClick={() => setFilter(key)}
                    className={
                      isActive
                        ? 'filter-btn px-2.5 py-1 rounded-lg bg-slate-900 text-white'
                        : 'filter-btn px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-100'
                    }
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="hidden xl:inline-flex items-center gap-1.5">
              <span className="w-3.5 h-2.5 rounded bg-indigo-500/25 border border-indigo-500 inline-block" />
              <span>Plan 计划</span>
            </span>
            <span className="hidden xl:inline-flex items-center gap-1.5">
              <span className="w-3.5 h-2.5 rounded bg-emerald-500 inline-block" />
              <span>Do 实际</span>
            </span>
            <span className="hidden xl:inline-flex items-center gap-1.5">
              <span className="w-3.5 h-2.5 rounded bg-amber-500 inline-block" />
              <span>超时</span>
            </span>
            <span className="hidden xl:inline-flex items-center gap-1.5">
              <span className="w-3.5 h-2.5 rounded bg-rose-500 inline-block" />
              <span>计划外</span>
            </span>

            <button
              id="scroll-default-window-btn"
              type="button"
              onClick={handleLocateDefaultWindow}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition inline-flex items-center gap-1"
              title="将时间轴快速定位回 07:00 - 21:00"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>定位 07:00-21:00</span>
            </button>

            <AddTaskPopover currentDate={currentDate} onAddTask={onAddTask} />
          </div>
        </div>

        {/* 甘特图渲染容器 */}
        <div
          id="gantt-container"
          ref={containerRef}
          className="overflow-x-auto min-h-[640px] h-[calc(100vh-195px)] border border-slate-200 rounded-xl bg-white relative"
        >
          {ganttMode === 'day' ? (
            <DayGanttTimeline
              containerRef={containerRef}
              currentDate={currentDate}
              tasks={tasks}
              filter={filter}
              onHourPxChange={handleHourPxChange}
              onEditTask={handleEditTask}
              onRequestCreateTask={handleRequestCreateTask}
              onOptimisticTaskPatch={onOptimisticTaskPatch}
              onCommitTaskPatch={onCommitTaskPatch}
            />
          ) : (
            <WeekGanttGrid
              currentDate={currentDate}
              tasks={tasks}
              filter={filter}
              onSelectDate={handleSelectWeekDate}
            />
          )}
        </div>

        {loading && (
          <div className="absolute right-7 bottom-7 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-md text-xs text-slate-600 pointer-events-none">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
            <span>正在同步排期数据...</span>
          </div>
        )}
      </div>

      <TaskDetailModal
        modalState={modalState}
        currentDate={currentDate}
        onClose={handleCloseModal}
        onCreateTask={onAddTask}
        onUpdateTask={onCommitTaskPatch}
        onDeleteTask={onDeleteTask}
      />
    </section>
  )
}

export default GanttView
