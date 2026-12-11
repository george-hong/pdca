'use client'

import {
  BarChart3,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  GanttChart,
  LayoutDashboard,
  Loader2,
  LogOut,
  User,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type ComponentType } from 'react'
import type { ActiveTab } from '@/hooks/useWorkspace'
import { addDays, formatLocalDate } from '@/lib/date'

export interface TopHeaderProps {
  username: string
  currentDate: string
  onDateChange: (nextDate: string) => void
  activeTab: ActiveTab
  onTabChange: (tab: ActiveTab) => void
}

const NAV_TABS: ReadonlyArray<{
  key: ActiveTab
  label: string
  Icon: ComponentType<{ className?: string }>
}> = [
  { key: 'daily', label: '甘特图 Plan/Do', Icon: GanttChart },
  { key: 'overview', label: '数据总览', Icon: LayoutDashboard },
  { key: 'habits', label: '习惯打卡', Icon: CheckSquare },
  { key: 'review', label: 'Check & Act', Icon: BarChart3 },
]

export function TopHeader({
  username,
  currentDate,
  onDateChange,
  activeTab,
  onTabChange,
}: TopHeaderProps) {
  const router = useRouter()
  const [loggingOut, setLoggingOut] = useState(false)

  const handleLogout = async () => {
    if (loggingOut) {
      return
    }
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
      })
    } finally {
      router.replace('/login')
      router.refresh()
      setLoggingOut(false)
    }
  }

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Logo + 标题 */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <GanttChart className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
              个人 PDCA 甘特图工作台
            </h1>
            <p className="text-xs text-slate-500">
              时间轴计划（Plan）· 实际执行（Do）· 偏差复盘（Check &amp; Act）
            </p>
          </div>
        </div>

        {/* 日期切换 */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            id="prev-day-btn"
            type="button"
            onClick={() => onDateChange(addDays(currentDate, -1))}
            className="p-1.5 rounded-lg hover:bg-white text-slate-600 transition"
            title="前一天"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            id="date-picker"
            type="date"
            value={currentDate}
            onChange={(e) => {
              if (e.target.value) {
                onDateChange(e.target.value)
              }
            }}
            className="bg-transparent text-xs sm:text-sm font-medium text-slate-800 px-1.5 py-1 focus:outline-none cursor-pointer"
          />
          <button
            id="next-day-btn"
            type="button"
            onClick={() => onDateChange(addDays(currentDate, 1))}
            className="p-1.5 rounded-lg hover:bg-white text-slate-600 transition"
            title="后一天"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            id="today-btn"
            type="button"
            onClick={() => onDateChange(formatLocalDate())}
            className="px-2.5 py-1 text-xs font-medium bg-white text-indigo-600 rounded-lg shadow-sm hover:bg-indigo-50 transition"
          >
            今天
          </button>
        </div>

        {/* 4 视图切换胶囊导航 + 当前账号与退出登录 */}
        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto justify-between xl:justify-end">
          <nav
            aria-label="工作台视图切换"
            className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl flex-1 sm:flex-initial justify-center"
          >
            {NAV_TABS.map(({ key, label, Icon }) => {
              const isActive = activeTab === key
              return (
                <button
                  key={key}
                  type="button"
                  data-tab={key}
                  onClick={() => onTabChange(key)}
                  className={
                    isActive
                      ? 'tab-btn active bg-slate-900 text-white flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center justify-center gap-1.5'
                      : 'tab-btn flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 transition flex items-center justify-center gap-1.5'
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              )
            })}
          </nav>

          <div className="flex items-center gap-1.5 ml-auto xl:ml-0">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 text-xs font-medium text-slate-700"
              title={`当前登录账号：${username}`}
            >
              <User className="w-3.5 h-3.5 text-indigo-600" />
              <span className="max-w-[110px] truncate">{username}</span>
            </span>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => {
                void handleLogout()
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-600 text-xs font-medium transition disabled:opacity-50"
              title="退出登录"
            >
              {loggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              <span>退出登录</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}

export default TopHeader
