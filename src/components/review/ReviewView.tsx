'use client'

import { Download, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { WeeklyHoursChart } from '@/components/review/WeeklyHoursChart'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import type { BackupPayload, DailyReview, PdcaTask } from '@/types/pdca'

export type PendingDangerAction =
  | { type: 'import'; file: File }
  | { type: 'reset' }

export function describeDangerConfirmAction(action: PendingDangerAction): {
  title: string
  description: string
  confirmText: string
} {
  if (action.type === 'import') {
    return {
      title: '确认导入 JSON 备份？',
      description: `即将导入备份文件「${action.file.name}」。该操作会全量覆盖当前账号在数据库中的所有任务、习惯打卡与复盘记录，不可撤销（建议先导出备份）。`,
      confirmText: '确认覆盖导入',
    }
  }
  return {
    title: '确认恢复示例数据？',
    description:
      '恢复示例数据将清空并覆盖当前账号在数据库中的所有任务、习惯与复盘记录，重置为默认演示数据。此操作不可撤销。',
    confirmText: '确认恢复示例',
  }
}

export interface ReviewViewProps {
  currentDate: string
  tasks: PdcaTask[]
  review: DailyReview
  onSaveReview: (reviewInput: DailyReview, date?: string) => Promise<boolean>
  onExportJson: () => Promise<boolean>
  onImportJson: (source: BackupPayload | string | File) => Promise<boolean>
  onResetDemoData: (date?: string) => Promise<boolean>
}

export function ReviewView({
  currentDate,
  tasks,
  review,
  onSaveReview,
  onExportJson,
  onImportJson,
  onResetDemoData,
}: ReviewViewProps) {
  const [wins, setWins] = useState<string>(review.wins)
  const [blockers, setBlockers] = useState<string>(review.blockers)
  const [actNext, setActNext] = useState<string>(review.actNext)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [isExporting, setIsExporting] = useState<boolean>(false)
  const [pendingAction, setPendingAction] = useState<PendingDangerAction | null>(null)
  const [confirmLoading, setConfirmLoading] = useState<boolean>(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setWins(review.wins)
    setBlockers(review.blockers)
    setActNext(review.actNext)
  }, [currentDate, review.wins, review.blockers, review.actNext])

  const handleSaveReview = async () => {
    if (isSaving) {
      return
    }
    setIsSaving(true)
    try {
      await onSaveReview(
        {
          wins: wins.trim(),
          blockers: blockers.trim(),
          actNext: actNext.trim(),
        },
        currentDate
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleExportClick = async () => {
    if (isExporting) {
      return
    }
    setIsExporting(true)
    try {
      await onExportJson()
    } finally {
      setIsExporting(false)
    }
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0]
    event.target.value = ''
    if (!selectedFile) {
      return
    }
    setPendingAction({ type: 'import', file: selectedFile })
  }

  const handleConfirmDangerAction = async () => {
    if (!pendingAction || confirmLoading) {
      return
    }
    setConfirmLoading(true)
    try {
      if (pendingAction.type === 'import') {
        await onImportJson(pendingAction.file)
      } else {
        await onResetDemoData(currentDate)
      }
      setPendingAction(null)
    } finally {
      setConfirmLoading(false)
    }
  }

  const confirmDialogMeta = pendingAction ? describeDangerConfirmAction(pendingAction) : null

  return (
    <section id="view-review" className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 近 7 天趋势图 */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                近 7 天计划 vs 实际耗时对比
              </h3>
              <p className="text-xs text-slate-500">
                观察预估准确性与每日精力分布（单位：小时）
              </p>
            </div>
          </div>
          <WeeklyHoursChart currentDate={currentDate} tasks={tasks} />
        </div>

        {/* Check & Act 结构化复盘表单 */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-amber-100 text-amber-700">
                  C · 检查
                </span>
                <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-violet-100 text-violet-700">
                  A · 改进
                </span>
                <h3 className="text-base font-bold text-slate-900">当日复盘记录</h3>
              </div>
              <span id="review-date-label" className="text-xs font-medium text-slate-500">
                {currentDate}
              </span>
            </div>

            <div>
              <label
                htmlFor="review-wins"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Check 1：今日做得好的地方 / 关键成果
              </label>
              <textarea
                id="review-wins"
                rows={2}
                value={wins}
                onChange={(e) => setWins(e.target.value)}
                placeholder="例如：上午专注完成核心需求文档，没有被消息打断..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="review-blockers"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Check 2：未完成原因 / 耗时偏差卡点
              </label>
              <textarea
                id="review-blockers"
                rows={2}
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
                placeholder="例如：临时会议占用 1 小时，低估了联调排查时间..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="review-act"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Act：下一步改进行动（明天如何调整）
              </label>
              <textarea
                id="review-act"
                rows={2}
                value={actNext}
                onChange={(e) => setActNext(e.target.value)}
                placeholder="例如：明天把深度工作块提前到 9:30-11:30，预留 20% 缓冲时间..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </div>

          <button
            id="save-review-btn"
            type="button"
            disabled={isSaving}
            onClick={() => {
              void handleSaveReview()
            }}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition"
          >
            保存当日复盘
          </button>
        </div>
      </div>

      {/* 数据存储与迁移面板 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-800">数据存储与迁移</h4>
          <p className="text-xs text-slate-500">
            当前数据实时持久化至 PostgreSQL 服务端数据库，支持导出 JSON 备份或跨环境导入恢复。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="export-json-btn"
            type="button"
            disabled={isExporting}
            onClick={() => {
              void handleExportClick()
            }}
            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 rounded-lg transition flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出 JSON</span>
          </button>

          <label className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>导入 JSON</span>
            <input
              id="import-json-input"
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <button
            id="reset-demo-btn"
            type="button"
            onClick={() => setPendingAction({ type: 'reset' })}
            className="px-3 py-1.5 text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg transition"
          >
            恢复示例数据
          </button>
        </div>
      </div>

      <ConfirmModal
        open={pendingAction !== null}
        title={confirmDialogMeta?.title ?? ''}
        description={confirmDialogMeta?.description}
        confirmText={confirmDialogMeta?.confirmText}
        variant="danger"
        loading={confirmLoading}
        onConfirm={handleConfirmDangerAction}
        onCancel={() => {
          if (!confirmLoading) {
            setPendingAction(null)
          }
        }}
      />
    </section>
  )
}

export default ReviewView
