import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

Object.assign(globalThis, { React })
import { TaskDetailModal } from '@/components/gantt/TaskDetailModal'
import { HabitsView, normalizeHabitTargetMinutes } from '@/components/habits/HabitsView'
import { OverviewView, formatHoursDiffDisplay } from '@/components/overview/OverviewView'
import { ReportModal, copyTextWithFallback } from '@/components/overview/ReportModal'
import { ReviewView, describeDangerConfirmAction } from '@/components/review/ReviewView'
import {
  ACTUAL_BAR_COLOR,
  BAR_BORDER_RADIUS,
  PLAN_BAR_COLOR,
  buildWeeklyHoursChartConfig,
  buildWeeklyHoursSeries,
} from '@/components/review/WeeklyHoursChart'
import type { DailyReview, PdcaHabit, PdcaTask } from '@/types/pdca'

function makeTask(overrides: Partial<PdcaTask> & Pick<PdcaTask, 'id' | 'title'>): PdcaTask {
  return {
    id: overrides.id,
    date: overrides.date ?? '2026-12-11',
    category: overrides.category ?? 'work',
    isUnplanned: overrides.isUnplanned ?? false,
    title: overrides.title,
    planStart: overrides.planStart ?? '09:00',
    planMinutes: overrides.planMinutes ?? 60,
    actualStart: overrides.actualStart ?? '',
    actualMinutes: overrides.actualMinutes ?? 0,
    status: overrides.status ?? 'planned',
    planNote: overrides.planNote ?? '',
    actualNote: overrides.actualNote ?? '',
    checkReason: overrides.checkReason ?? '',
  }
}

describe('Task 7: OverviewView, ReportModal, HabitsView, WeeklyHoursChart & ReviewView', () => {
  describe('OverviewView & ReportModal helpers + markup', () => {
    it('formats positive, negative, and zero hour diffs with optional unplanned minutes note', () => {
      expect(formatHoursDiffDisplay({ diffMins: 25, unplannedMins: 40 })).toEqual({
        text: '实际超出计划 +25m（含计划外 40m）',
        className: 'text-xs mt-1 text-amber-600',
      })
      expect(formatHoursDiffDisplay({ diffMins: -15, unplannedMins: 0 })).toEqual({
        text: '比计划节省 15m',
        className: 'text-xs mt-1 text-emerald-600',
      })
      expect(formatHoursDiffDisplay({ diffMins: 0, unplannedMins: 30 })).toEqual({
        text: '与计划耗时一致（含计划外 30m）',
        className: 'text-xs mt-1 text-slate-400',
      })
    })

    it('copies markdown via Clipboard API first and falls back to select + execCommand when Clipboard rejects', async () => {
      const writeTextOk = vi.fn().mockResolvedValue(undefined)
      const ok = await copyTextWithFallback('# Report', {
        clipboard: { writeText: writeTextOk },
      })
      expect(ok).toBe(true)
      expect(writeTextOk).toHaveBeenCalledWith('# Report')

      const writeTextFail = vi.fn().mockRejectedValue(new Error('Permission denied'))
      const select = vi.fn()
      const focus = vi.fn()
      const execCopy = vi.fn().mockReturnValue(true)

      const fallbackOk = await copyTextWithFallback('# Fallback Report', {
        clipboard: { writeText: writeTextFail },
        fallbackElement: { focus, select },
        execCopy,
      })
      expect(fallbackOk).toBe(true)
      expect(focus).toHaveBeenCalledTimes(1)
      expect(select).toHaveBeenCalledTimes(1)
      expect(execCopy).toHaveBeenCalledTimes(1)
    })

    it('renders 4 KPI cards, task status grid, and ReportModal markdown preview accurately', () => {
      const date = '2026-12-11'
      const tasks: PdcaTask[] = [
        makeTask({
          id: 't1',
          date,
          title: '架构设计评审',
          planMinutes: 90,
          actualMinutes: 90,
          status: 'done',
          actualNote: '准时通过评审',
        }),
        makeTask({
          id: 't2',
          date,
          isUnplanned: true,
          title: '线上紧急排障',
          planMinutes: 0,
          actualMinutes: 30,
          status: 'done',
        }),
      ]
      const habits: PdcaHabit[] = [
        {
          id: 'h1',
          name: '早间复盘',
          targetMinutes: 15,
          logs: { [date]: { done: true, actualMinutes: 15 } },
        },
      ]
      const review: DailyReview = {
        wins: '完成核心评审',
        blockers: '线上突发告警',
        actNext: '补充监控告警规则',
      }

      const html = renderToStaticMarkup(
        <OverviewView
          currentDate={date}
          tasks={tasks}
          habits={habits}
          review={review}
          onDeferUnfinished={async () => 0}
          onShowToast={() => {}}
        />
      )

      expect(html).toContain('id="view-overview"')
      expect(html).toContain('100%')
      expect(html).toContain('计划内 1/1 完成 · 计划外 1 项')
      expect(html).toContain('1.5h / 2.0h')
      expect(html).toContain('实际超出计划 +30m（含计划外 30m）')
      expect(html).toContain('今日完成率 100%')
      expect(html).toContain('生成复盘报告')
      expect(html).toContain('未完成顺延明日')
      expect(html).toContain('架构设计评审')
      expect(html).toContain('准时通过评审')

      const modalHtml = renderToStaticMarkup(
        <ReportModal
          open={true}
          markdown="# 个人 PDCA 工作与习惯总结"
          onClose={() => {}}
          onToast={() => {}}
        />
      )
      expect(modalHtml).toContain('id="report-modal"')
      expect(modalHtml).toContain('复制 Markdown')
      expect(modalHtml).toContain('# 个人 PDCA 工作与习惯总结')
    })
  })

  describe('HabitsView helpers + 7-day matrix markup', () => {
    it('clamps target minutes into [5, 300] and defaults invalid values to 30', () => {
      expect(normalizeHabitTargetMinutes('30')).toBe(30)
      expect(normalizeHabitTargetMinutes('2')).toBe(5)
      expect(normalizeHabitTargetMinutes('480')).toBe(300)
      expect(normalizeHabitTargetMinutes('')).toBe(30)
      expect(normalizeHabitTargetMinutes(Number.NaN)).toBe(30)
    })

    it('renders add-habit form, 7-day check matrix, and streak badge', () => {
      const currentDate = '2026-12-11'
      const habits: PdcaHabit[] = [
        {
          id: 'h_read',
          name: '英语技术阅读',
          targetMinutes: 30,
          logs: {
            '2026-12-09': { done: true, actualMinutes: 30 },
            '2026-12-10': { done: true, actualMinutes: 30 },
            '2026-12-11': { done: true, actualMinutes: 30 },
          },
        },
      ]

      const html = renderToStaticMarkup(
        <HabitsView
          currentDate={currentDate}
          habits={habits}
          onAddHabit={async () => null}
          onDeleteHabit={async () => true}
          onToggleHabitLog={async () => true}
        />
      )

      expect(html).toContain('id="view-habits"')
      expect(html).toContain('id="add-habit-form"')
      expect(html).toContain('step="5"')
      expect(html).toContain('pointer-events-none">目标分钟</span>')
      expect(html).toContain('12-05')
      expect(html).toContain('12-11')
      expect(html).toContain('英语技术阅读')
      expect(html).toContain('每日目标 30 分钟')
      expect(html).toContain('3 天')
      expect(html).toContain('data-habit-toggle="h_read"')
      expect(html).toContain('data-delete-habit="h_read"')
    })

    it('renders TaskDetailModal with 1440 max minutes, 5m plan step, and disabled plan inputs when unplanned', () => {
      const unplannedTask = makeTask({
        id: 'u-1',
        title: '临时故障排查',
        isUnplanned: true,
        planStart: '',
        planMinutes: 0,
        actualStart: '10:00',
        actualMinutes: 500,
        status: 'done',
      })

      const modalHtml = renderToStaticMarkup(
        <TaskDetailModal
          modalState={{ mode: 'edit', task: unplannedTask }}
          currentDate="2026-12-11"
          onClose={() => {}}
          onCreateTask={async () => null}
          onUpdateTask={async () => null}
          onDeleteTask={async () => true}
        />
      )

      expect(modalHtml).toContain('id="edit-plan-minutes"')
      expect(modalHtml).toContain('max="1440"')
      expect(modalHtml).toContain('step="5"')
      expect(modalHtml).toContain('id="edit-plan-start" type="time" disabled=""')
      expect(modalHtml).toContain('id="edit-plan-minutes" type="number" min="0" max="1440" step="5" disabled=""')
      expect(modalHtml).toContain('id="edit-plan-note" type="text" disabled=""')
    })
  })

  describe('WeeklyHoursChart & ReviewView', () => {
    it('aggregates 7-day plan vs actual hours and configures Chart.js grouped bar datasets', () => {
      const currentDate = '2026-12-11'
      const tasks: PdcaTask[] = [
        makeTask({
          id: 'd-2-a',
          date: '2026-12-09',
          title: 'Task A',
          planMinutes: 90,
          actualMinutes: 60,
        }),
        makeTask({
          id: 'today-a',
          date: '2026-12-11',
          title: 'Task B',
          planMinutes: 120,
          actualMinutes: 150,
        }),
        makeTask({
          id: 'today-unplanned',
          date: '2026-12-11',
          isUnplanned: true,
          title: 'Unplanned C',
          planMinutes: 0,
          actualMinutes: 30,
        }),
      ]

      const series = buildWeeklyHoursSeries(currentDate, tasks)
      expect(series.labels).toEqual([
        '12-05',
        '12-06',
        '12-07',
        '12-08',
        '12-09',
        '12-10',
        '12-11',
      ])
      expect(series.planHours).toEqual([0, 0, 0, 0, 1.5, 0, 2])
      expect(series.actualHours).toEqual([0, 0, 0, 0, 1, 0, 3])

      const config = buildWeeklyHoursChartConfig(series)
      expect(config.type).toBe('bar')
      expect(config.data.datasets).toHaveLength(2)
      expect(config.data.datasets[0]).toMatchObject({
        label: '计划耗时 (小时)',
        backgroundColor: PLAN_BAR_COLOR,
        borderRadius: BAR_BORDER_RADIUS,
        data: series.planHours,
      })
      expect(config.data.datasets[1]).toMatchObject({
        label: '实际耗时 (小时)',
        backgroundColor: ACTUAL_BAR_COLOR,
        borderRadius: BAR_BORDER_RADIUS,
        data: series.actualHours,
      })
    })

    it('produces explicit ConfirmModal descriptions for import and reset actions and renders ReviewView cleanly in SSR', () => {
      const fakeFile = new File(['{}'], 'pdca_backup_2026-12-11.json', {
        type: 'application/json',
      })
      const importMeta = describeDangerConfirmAction({ type: 'import', file: fakeFile })
      expect(importMeta.title).toContain('确认导入 JSON 备份')
      expect(importMeta.description).toContain('pdca_backup_2026-12-11.json')

      const resetMeta = describeDangerConfirmAction({ type: 'reset' })
      expect(resetMeta.title).toContain('确认恢复示例数据')

      const html = renderToStaticMarkup(
        <ReviewView
          currentDate="2026-12-11"
          tasks={[]}
          review={{
            wins: '专注编码 3 小时',
            blockers: '联调环境延迟',
            actNext: '提前准备 Mock 用例',
          }}
          onSaveReview={async () => true}
          onExportJson={async () => true}
          onImportJson={async () => true}
          onResetDemoData={async () => true}
        />
      )

      expect(html).toContain('id="view-review"')
      expect(html).toContain('id="pdca-chart"')
      expect(html).toContain('Check 1：今日做得好的地方 / 关键成果')
      expect(html).toContain('Check 2：未完成原因 / 耗时偏差卡点')
      expect(html).toContain('Act：下一步改进行动（明天如何调整）')
      expect(html).toContain('专注编码 3 小时')
      expect(html).toContain('PostgreSQL')
      expect(html).toContain('导出 JSON')
      expect(html).toContain('导入 JSON')
      expect(html).toContain('恢复示例数据')
    })
  })
})
