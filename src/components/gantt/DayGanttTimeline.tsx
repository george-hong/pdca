'use client'

import { PlusCircle, Zap } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import {
  GANTT_FALLBACK_CONTAINER_PX,
  GANTT_LEFT_COL_PX,
  STATUS_BADGE_MAP,
  calcCreateRangeFromPointer,
  calcHourWidthPx,
  filterTasks,
  pointerXToOffsetMins,
  type CreateTrackType,
  type GanttFilter,
} from '@/components/gantt/gantt-helpers'
import type { TaskPatchPayload } from '@/hooks/useWorkspace'
import {
  DEFAULT_VIEW_START_HOUR,
  TOTAL_DAY_MINS,
  addMinsToTime,
  clampMovedStart,
  clampResizedDuration,
  offsetMinsToTime,
  timeToOffsetMins,
} from '@/lib/date'
import type { PdcaTask } from '@/types/pdca'

export interface DayGanttTimelineProps {
  containerRef: RefObject<HTMLDivElement | null>
  currentDate: string
  tasks: PdcaTask[]
  filter: GanttFilter
  onHourPxChange?: (hourPx: number) => void
  onEditTask: (task: PdcaTask) => void
  onRequestCreateTask: (startTime: string, minutes: number, isUnplanned: boolean) => void
  onOptimisticTaskPatch: (id: string, patch: TaskPatchPayload) => void
  onCommitTaskPatch: (
    id: string,
    patch: TaskPatchPayload,
    successMessage?: string
  ) => Promise<PdcaTask | null>
}

type BarType = 'plan' | 'actual'

type DragContext =
  | {
      mode: 'pan'
      startX: number
      origScrollLeft: number
      moved: boolean
    }
  | {
      mode: 'create'
      trackType: CreateTrackType
      startX: number
      trackLeft: number
      trackWidth: number
      anchorOffset: number
      currentOffset: number
      moved: boolean
    }
  | {
      mode: 'move' | 'resize'
      barType: BarType
      taskId: string
      startX: number
      moved: boolean
      trackWidth: number
      origStartTime: string
      origOffset: number
      origDuration: number
      lastAppliedKey: string
      latestPatch: TaskPatchPayload | null
    }

interface CreatePreviewState {
  trackType: CreateTrackType
  startTime: string
  minutes: number
}

const HOURS = Array.from({ length: 24 }, (_, idx) => idx)

export function DayGanttTimeline({
  containerRef,
  currentDate,
  tasks,
  filter,
  onHourPxChange,
  onEditTask,
  onRequestCreateTask,
  onOptimisticTaskPatch,
  onCommitTaskPatch,
}: DayGanttTimelineProps) {
  const [hourPx, setHourPx] = useState<number>(() =>
    calcHourWidthPx(GANTT_FALLBACK_CONTAINER_PX, GANTT_LEFT_COL_PX)
  )
  const [createPreview, setCreatePreview] = useState<CreatePreviewState | null>(null)

  const dragRef = useRef<DragContext | null>(null)
  const lastTouchEndTsRef = useRef<number>(0)
  const tasksRef = useRef<PdcaTask[]>(tasks)
  tasksRef.current = tasks

  const callbacksRef = useRef({
    onHourPxChange,
    onEditTask,
    onRequestCreateTask,
    onOptimisticTaskPatch,
    onCommitTaskPatch,
  })
  callbacksRef.current = {
    onHourPxChange,
    onEditTask,
    onRequestCreateTask,
    onOptimisticTaskPatch,
    onCommitTaskPatch,
  }

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    const measuredWidth =
      container.clientWidth > 0 ? container.clientWidth : GANTT_FALLBACK_CONTAINER_PX
    const initialHourPx = calcHourWidthPx(measuredWidth, GANTT_LEFT_COL_PX)
    setHourPx(initialHourPx)
    callbacksRef.current.onHourPxChange?.(initialHourPx)
    container.scrollLeft = DEFAULT_VIEW_START_HOUR * initialHourPx
  }, [containerRef])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') {
      return
    }

    const observer = new ResizeObserver(() => {
      if (container.clientWidth <= 0) {
        return
      }
      const nextHourPx = calcHourWidthPx(container.clientWidth, GANTT_LEFT_COL_PX)
      setHourPx((prev) => {
        if (prev !== nextHourPx) {
          callbacksRef.current.onHourPxChange?.(nextHourPx)
        }
        return nextHourPx
      })
    })

    observer.observe(container)
    return () => {
      observer.disconnect()
    }
  }, [containerRef])

  useEffect(() => {
    const handlePointerMove = (clientX: number) => {
      const ctx = dragRef.current
      if (!ctx) {
        return
      }

      if (ctx.mode === 'pan') {
        const container = containerRef.current
        if (!container) {
          return
        }
        const dx = clientX - ctx.startX
        if (Math.abs(dx) > 2) {
          ctx.moved = true
        }
        container.scrollLeft = ctx.origScrollLeft - dx
        return
      }

      if (ctx.mode === 'create') {
        if (Math.abs(clientX - ctx.startX) > 4) {
          ctx.moved = true
        }
        const rawOffset = pointerXToOffsetMins(clientX, ctx.trackLeft, ctx.trackWidth)
        ctx.currentOffset = rawOffset
        const range = calcCreateRangeFromPointer(ctx.anchorOffset, rawOffset, ctx.moved)
        setCreatePreview({
          trackType: ctx.trackType,
          startTime: range.startTime,
          minutes: range.minutes,
        })
        return
      }

      const dx = clientX - ctx.startX
      if (Math.abs(dx) > 4) {
        ctx.moved = true
      }
      if (!ctx.moved || ctx.trackWidth <= 0) {
        return
      }

      const rawDeltaMins = (dx / ctx.trackWidth) * TOTAL_DAY_MINS

      if (ctx.mode === 'move') {
        const nextStart = clampMovedStart(ctx.origOffset, ctx.origDuration, rawDeltaMins)
        const key = `move:${nextStart}`
        if (key === ctx.lastAppliedKey) {
          return
        }
        ctx.lastAppliedKey = key
        const patch: TaskPatchPayload =
          ctx.barType === 'plan' ? { planStart: nextStart } : { actualStart: nextStart }
        ctx.latestPatch = patch
        callbacksRef.current.onOptimisticTaskPatch(ctx.taskId, patch)
      } else {
        const nextDur = clampResizedDuration(ctx.origOffset, ctx.origDuration, rawDeltaMins)
        const key = `resize:${nextDur}`
        if (key === ctx.lastAppliedKey) {
          return
        }
        ctx.lastAppliedKey = key
        const patch: TaskPatchPayload =
          ctx.barType === 'plan' ? { planMinutes: nextDur } : { actualMinutes: nextDur }
        ctx.latestPatch = patch
        callbacksRef.current.onOptimisticTaskPatch(ctx.taskId, patch)
      }
    }

    const handlePointerEnd = () => {
      const ctx = dragRef.current
      if (!ctx) {
        return
      }
      dragRef.current = null

      if (ctx.mode === 'pan') {
        return
      }

      if (ctx.mode === 'create') {
        setCreatePreview(null)
        const range = calcCreateRangeFromPointer(
          ctx.anchorOffset,
          ctx.currentOffset,
          ctx.moved
        )
        callbacksRef.current.onRequestCreateTask(
          range.startTime,
          range.minutes,
          ctx.trackType === 'unplanned'
        )
        return
      }

      if (ctx.moved) {
        if (ctx.latestPatch !== null) {
          void callbacksRef.current.onCommitTaskPatch(
            ctx.taskId,
            ctx.latestPatch,
            '已更新甘特图时段'
          )
        }
      } else {
        const targetTask = tasksRef.current.find((item) => item.id === ctx.taskId)
        if (targetTask) {
          callbacksRef.current.onEditTask(targetTask)
        }
      }
    }

    const onMouseMove = (event: MouseEvent) => {
      handlePointerMove(event.clientX)
    }
    const onMouseUp = () => {
      handlePointerEnd()
    }
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (dragRef.current && touch) {
        handlePointerMove(touch.clientX)
      }
    }
    const onTouchEnd = () => {
      if (dragRef.current) {
        lastTouchEndTsRef.current = Date.now()
      }
      handlePointerEnd()
    }
    const onTouchCancel = () => {
      const ctx = dragRef.current
      if (!ctx) {
        return
      }
      dragRef.current = null
      lastTouchEndTsRef.current = Date.now()

      if (ctx.mode === 'create') {
        setCreatePreview(null)
        return
      }

      if ((ctx.mode === 'move' || ctx.mode === 'resize') && ctx.latestPatch !== null) {
        const restorePatch: TaskPatchPayload =
          ctx.mode === 'move'
            ? ctx.barType === 'plan'
              ? { planStart: ctx.origStartTime }
              : { actualStart: ctx.origStartTime }
            : ctx.barType === 'plan'
              ? { planMinutes: ctx.origDuration }
              : { actualMinutes: ctx.origDuration }
        callbacksRef.current.onOptimisticTaskPatch(ctx.taskId, restorePatch)
      }
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd)
    window.addEventListener('touchcancel', onTouchCancel)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchCancel)
    }
  }, [containerRef])

  const dayTasks = useMemo(
    () => filterTasks(tasks, currentDate, filter),
    [tasks, currentDate, filter]
  )

  const timelinePx = hourPx * 24
  const totalTablePx = GANTT_LEFT_COL_PX + timelinePx

  const isRecentTouch = () => Date.now() - lastTouchEndTsRef.current < 400

  const startHeaderPan = (clientX: number) => {
    const container = containerRef.current
    if (!container) {
      return
    }
    dragRef.current = {
      mode: 'pan',
      startX: clientX,
      origScrollLeft: container.scrollLeft,
      moved: false,
    }
  }

  const startCreateDrag = (
    clientX: number,
    trackType: CreateTrackType,
    trackEl: HTMLDivElement
  ) => {
    const rect = trackEl.getBoundingClientRect()
    const trackWidth = rect.width > 0 ? rect.width : timelinePx
    const rawOffset = pointerXToOffsetMins(clientX, rect.left, trackWidth)
    const snapped = Math.max(0, Math.min(TOTAL_DAY_MINS - 15, Math.round(rawOffset / 15) * 15))
    const initialRange = calcCreateRangeFromPointer(snapped, snapped, false)

    dragRef.current = {
      mode: 'create',
      trackType,
      startX: clientX,
      trackLeft: rect.left,
      trackWidth,
      anchorOffset: snapped,
      currentOffset: snapped,
      moved: false,
    }
    setCreatePreview({
      trackType,
      startTime: initialRange.startTime,
      minutes: initialRange.minutes,
    })
  }

  const startBarDrag = (
    clientX: number,
    mode: 'move' | 'resize',
    barType: BarType,
    task: PdcaTask
  ) => {
    const startTime =
      barType === 'plan'
        ? task.planStart || '09:00'
        : task.actualStart || task.planStart || '09:00'
    const duration =
      barType === 'plan'
        ? Number(task.planMinutes) || 30
        : Number(task.actualMinutes) || 30

    const origOffset = timeToOffsetMins(startTime)

    dragRef.current = {
      mode,
      barType,
      taskId: task.id,
      startX: clientX,
      moved: false,
      trackWidth: timelinePx,
      origStartTime: startTime,
      origOffset,
      origDuration: duration,
      lastAppliedKey:
        mode === 'move' ? `move:${offsetMinsToTime(origOffset)}` : `resize:${duration}`,
      latestPatch: null,
    }
  }

  const handleQuickLogActual = (task: PdcaTask) => {
    void onCommitTaskPatch(
      task.id,
      {
        actualStart: task.planStart || '09:00',
        actualMinutes: task.planMinutes || 30,
        status: 'done',
      },
      '已记录实际执行（可拖拽绿色条微调或点击编辑）'
    )
  }

  const gridLines = (
    <div className="absolute inset-0 flex pointer-events-none">
      {HOURS.map((h) => {
        const isOffHours = h < 7 || h >= 21
        return (
          <div
            key={h}
            style={{ width: `${hourPx}px` }}
            className={`shrink-0 border-l border-slate-100 h-full ${
              isOffHours ? 'bg-slate-50/80' : ''
            }`}
          />
        )
      })}
    </div>
  )

  const renderPreviewOverlay = (trackType: CreateTrackType) => {
    if (!createPreview || createPreview.trackType !== trackType) {
      return null
    }
    const startOff = timeToOffsetMins(createPreview.startTime)
    const endTime = addMinsToTime(createPreview.startTime, createPreview.minutes)
    const leftPct = (startOff / TOTAL_DAY_MINS) * 100
    const widthPct = (createPreview.minutes / TOTAL_DAY_MINS) * 100

    const cls =
      trackType === 'unplanned'
        ? 'absolute top-1.5 bottom-1.5 rounded-lg bg-rose-500/25 border-2 border-dashed border-rose-600 text-rose-900 text-xs font-semibold px-2 flex items-center pointer-events-none z-10 whitespace-nowrap overflow-hidden'
        : 'absolute top-1.5 bottom-1.5 rounded-lg bg-indigo-500/25 border-2 border-dashed border-indigo-600 text-indigo-900 text-xs font-semibold px-2 flex items-center pointer-events-none z-10 whitespace-nowrap overflow-hidden'

    return (
      <div
        id={
          trackType === 'unplanned' ? 'create-preview-unplanned' : 'create-preview-plan'
        }
        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
        className={cls}
      >
        {trackType === 'unplanned' ? '计划外 ' : 'Plan '}
        {createPreview.startTime}-{endTime} ({createPreview.minutes}m)
      </div>
    )
  }

  return (
    <div style={{ width: `${totalTablePx}px` }}>
      {/* 24 小时时间刻度表头 */}
      <div className="flex border-b border-slate-200 bg-slate-50">
        <div className="w-72 shrink-0 px-3.5 py-2.5 text-xs font-semibold text-slate-600 border-r border-slate-200 sticky left-0 z-20 bg-slate-50 flex items-center justify-between shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
          <span>任务 / 习惯</span>
          {dayTasks.length > 0 && (
            <span className="text-[11px] text-slate-400 font-normal">
              共 {dayTasks.length} 项
            </span>
          )}
        </div>

        <div
          data-pan-header="true"
          style={{ width: `${timelinePx}px` }}
          onMouseDown={(e) => {
            if (e.button === 0 && !isRecentTouch()) {
              startHeaderPan(e.clientX)
            }
          }}
          onTouchStart={(e) => {
            const touch = e.touches[0]
            if (touch) {
              startHeaderPan(touch.clientX)
            }
          }}
          className="shrink-0 flex cursor-grab active:cursor-grabbing"
          title="按住左右拖动可平移 24 小时时间轴"
        >
          {HOURS.map((h) => {
            const label = `${String(h).padStart(2, '0')}:00`
            const isOffHours = h < 7 || h >= 21
            return (
              <div
                key={h}
                style={{ width: `${hourPx}px` }}
                className={`shrink-0 border-l border-slate-200/70 text-[11px] ${
                  isOffHours ? 'text-slate-400 bg-slate-100/80' : 'text-slate-600'
                } pl-1.5 py-2 font-medium select-none`}
              >
                {label}
              </div>
            )
          })}
        </div>
      </div>

      {/* 任务双轨行列表 */}
      <div>
        {dayTasks.map((task) => {
          const isUnplanned = Boolean(task.isUnplanned)
          const planOffset = !isUnplanned
            ? Math.max(
                0,
                Math.min(
                  TOTAL_DAY_MINS - 15,
                  timeToOffsetMins(task.planStart || '09:00')
                )
              )
            : 0
          const planDur = !isUnplanned
            ? Math.max(
                15,
                Math.min(TOTAL_DAY_MINS - planOffset, Number(task.planMinutes) || 30)
              )
            : 0
          const planLeftPct = (planOffset / TOTAL_DAY_MINS) * 100
          const planWidthPct = (planDur / TOTAL_DAY_MINS) * 100
          const planEndStr = !isUnplanned
            ? addMinsToTime(task.planStart || '09:00', planDur)
            : ''

          const hasActual = task.actualMinutes > 0 && Boolean(task.actualStart)
          const actOffset = hasActual
            ? Math.max(
                0,
                Math.min(TOTAL_DAY_MINS - 15, timeToOffsetMins(task.actualStart))
              )
            : planOffset
          const actDur = hasActual
            ? Math.max(
                15,
                Math.min(TOTAL_DAY_MINS - actOffset, Number(task.actualMinutes))
              )
            : 0
          const actLeftPct = (actOffset / TOTAL_DAY_MINS) * 100
          const actWidthPct = (actDur / TOTAL_DAY_MINS) * 100
          const actEndStr = hasActual ? addMinsToTime(task.actualStart, actDur) : ''
          const isOvertime = !isUnplanned && hasActual && actDur > planDur

          const statusInfo = STATUS_BADGE_MAP[task.status] ?? STATUS_BADGE_MAP.planned
          const doBarColor = isUnplanned
            ? 'bg-rose-500 hover:bg-rose-600'
            : isOvertime
              ? 'bg-amber-500 hover:bg-amber-600'
              : 'bg-emerald-500 hover:bg-emerald-600'

          return (
            <div
              key={task.id}
              className="flex border-b border-slate-100 hover:bg-slate-50/70 transition group"
            >
              {/* 左侧任务信息列 */}
              <div
                className={`w-72 shrink-0 p-3.5 border-r border-slate-200 sticky left-0 z-20 ${
                  isUnplanned
                    ? 'bg-rose-50/30 group-hover:bg-rose-50/60'
                    : 'bg-white group-hover:bg-slate-50'
                } transition flex flex-col justify-center gap-1.5 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 flex-wrap">
                    {task.category === 'work' ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-indigo-50 text-indigo-700">
                        工作
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-emerald-50 text-emerald-700">
                        习惯
                      </span>
                    )}
                    {isUnplanned && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-100 text-rose-700">
                        计划外
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${statusInfo.cls}`}
                    >
                      {statusInfo.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-edit-task={task.id}
                    onClick={() => onEditTask(task)}
                    className="text-[11px] text-indigo-600 hover:underline font-medium shrink-0"
                  >
                    编辑
                  </button>
                </div>

                <button
                  type="button"
                  data-edit-task={task.id}
                  onClick={() => onEditTask(task)}
                  className="text-left text-xs font-semibold text-slate-900 truncate hover:text-indigo-600"
                  title={task.title}
                >
                  {task.title}
                </button>

                <div className="text-[11px] text-slate-400 flex items-center justify-between">
                  <span>
                    {isUnplanned ? (
                      <span className="text-rose-500">无计划（临时插入）</span>
                    ) : (
                      `P: ${task.planStart}-${planEndStr}`
                    )}
                  </span>
                  <span>
                    {hasActual ? `D: ${task.actualStart} (${actDur}m)` : '待记录'}
                  </span>
                </div>
              </div>

              {/* 右侧甘特时间轴双轨 */}
              <div
                style={{ width: `${timelinePx}px` }}
                className="shrink-0 relative py-3 min-h-[88px]"
                data-track-id={task.id}
              >
                {gridLines}

                {/* 上轨：Plan 计划条（计划外任务显示无计划标记） */}
                {!isUnplanned ? (
                  <div
                    data-bar-type="plan"
                    data-task-id={task.id}
                    style={{ left: `${planLeftPct}%`, width: `${planWidthPct}%` }}
                    onMouseDown={(e) => {
                      if (e.button === 0 && !isRecentTouch()) {
                        e.stopPropagation()
                        startBarDrag(e.clientX, 'move', 'plan', task)
                      }
                    }}
                    onTouchStart={(e) => {
                      const touch = e.touches[0]
                      if (touch) {
                        e.stopPropagation()
                        startBarDrag(touch.clientX, 'move', 'plan', task)
                      }
                    }}
                    className="gantt-bar absolute top-2.5 h-7 rounded-lg bg-indigo-500/20 border border-indigo-500 text-indigo-900 text-xs font-medium px-2 flex items-center justify-between cursor-grab active:cursor-grabbing shadow-sm hover:bg-indigo-500/30"
                    title={`计划：${task.planStart} - ${planEndStr}（${planDur}分钟），拖拽可调整时间`}
                  >
                    <span className="truncate pointer-events-none">P {task.planStart}</span>
                    <span
                      data-resize="plan"
                      data-task-id={task.id}
                      onMouseDown={(e) => {
                        if (e.button === 0 && !isRecentTouch()) {
                          e.stopPropagation()
                          startBarDrag(e.clientX, 'resize', 'plan', task)
                        }
                      }}
                      onTouchStart={(e) => {
                        const touch = e.touches[0]
                        if (touch) {
                          e.stopPropagation()
                          startBarDrag(touch.clientX, 'resize', 'plan', task)
                        }
                      }}
                      className="gantt-resize-handle w-2 h-full shrink-0 hover:bg-indigo-500/40 rounded-r"
                      title="拖拽调整计划时长"
                    />
                  </div>
                ) : (
                  <div
                    style={{ left: `${actLeftPct}%` }}
                    className="absolute top-3 text-[11px] text-rose-400 font-medium pointer-events-none whitespace-nowrap"
                  >
                    计划外插入（无 Plan）
                  </div>
                )}

                {/* 下轨：Do 实际条 */}
                {hasActual ? (
                  <div
                    data-bar-type="actual"
                    data-task-id={task.id}
                    style={{ left: `${actLeftPct}%`, width: `${actWidthPct}%` }}
                    onMouseDown={(e) => {
                      if (e.button === 0 && !isRecentTouch()) {
                        e.stopPropagation()
                        startBarDrag(e.clientX, 'move', 'actual', task)
                      }
                    }}
                    onTouchStart={(e) => {
                      const touch = e.touches[0]
                      if (touch) {
                        e.stopPropagation()
                        startBarDrag(touch.clientX, 'move', 'actual', task)
                      }
                    }}
                    className={`gantt-bar absolute bottom-2.5 h-7 rounded-lg ${doBarColor} text-white text-xs font-medium px-2 flex items-center justify-between cursor-grab active:cursor-grabbing shadow-sm`}
                    title={`实际：${task.actualStart} - ${actEndStr}（${actDur}分钟），拖拽可调整`}
                  >
                    <span className="truncate pointer-events-none">
                      {isUnplanned ? '计划外 ' : 'D '}
                      {actDur}m
                    </span>
                    <span
                      data-resize="actual"
                      data-task-id={task.id}
                      onMouseDown={(e) => {
                        if (e.button === 0 && !isRecentTouch()) {
                          e.stopPropagation()
                          startBarDrag(e.clientX, 'resize', 'actual', task)
                        }
                      }}
                      onTouchStart={(e) => {
                        const touch = e.touches[0]
                        if (touch) {
                          e.stopPropagation()
                          startBarDrag(touch.clientX, 'resize', 'actual', task)
                        }
                      }}
                      className="gantt-resize-handle w-2 h-full shrink-0 hover:bg-white/30 rounded-r"
                      title="拖拽调整实际时长"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    data-quick-log={task.id}
                    style={{ left: `${planLeftPct}%` }}
                    onClick={() => handleQuickLogActual(task)}
                    className="absolute bottom-2.5 h-7 px-2.5 rounded-lg border border-dashed border-emerald-400 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 text-xs font-medium transition"
                    title="点击快速记录实际执行情况"
                  >
                    + 记录实际 Do
                  </button>
                )}
              </div>
            </div>
          )
        })}

        {/* 底部常驻双轨拖拽框选创建行 */}
        <div className="flex bg-slate-50/50">
          <div className="w-72 shrink-0 p-3 border-r border-slate-200 sticky left-0 z-20 bg-slate-50 flex flex-col justify-center gap-1.5 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
            <div className="flex items-center gap-1.5 text-xs text-indigo-700 font-semibold">
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span>上轨拖拽：创建计划内 Plan</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-rose-700 font-semibold">
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>下轨拖拽：记录计划外 Do</span>
            </div>
          </div>

          <div
            style={{ width: `${timelinePx}px` }}
            className="shrink-0 relative flex flex-col select-none"
          >
            <div
              data-create-track="plan"
              onMouseDown={(e) => {
                if (e.button === 0 && !isRecentTouch()) {
                  startCreateDrag(e.clientX, 'plan', e.currentTarget)
                }
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0]
                if (touch) {
                  startCreateDrag(touch.clientX, 'plan', e.currentTarget)
                }
              }}
              className="relative h-11 border-b border-dashed border-slate-200 cursor-crosshair hover:bg-indigo-50/40 transition"
            >
              {gridLines}
              {renderPreviewOverlay('plan')}
              <div
                style={{ left: `${DEFAULT_VIEW_START_HOUR * hourPx + 20}px` }}
                className="absolute inset-y-0 flex items-center text-[11px] text-indigo-500/80 pointer-events-none"
              >
                按住拖拽框选「计划内 Plan」时段...
              </div>
            </div>

            <div
              data-create-track="unplanned"
              onMouseDown={(e) => {
                if (e.button === 0 && !isRecentTouch()) {
                  startCreateDrag(e.clientX, 'unplanned', e.currentTarget)
                }
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0]
                if (touch) {
                  startCreateDrag(touch.clientX, 'unplanned', e.currentTarget)
                }
              }}
              className="relative h-11 cursor-crosshair hover:bg-rose-50/40 transition"
            >
              {gridLines}
              {renderPreviewOverlay('unplanned')}
              <div
                style={{ left: `${DEFAULT_VIEW_START_HOUR * hourPx + 20}px` }}
                className="absolute inset-y-0 flex items-center text-[11px] text-rose-500/80 pointer-events-none"
              >
                按住拖拽直接记录「计划外实际 Do」时段（临时插单 / 突发事项）...
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DayGanttTimeline
