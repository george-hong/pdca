'use client'

import { GanttView } from '@/components/gantt/GanttView'
import { TopHeader } from '@/components/layout/TopHeader'
import { Toast } from '@/components/ui/Toast'
import { useWorkspace } from '@/hooks/useWorkspace'

export interface WorkspaceAppProps {
  username: string
  initialDate?: string
}

export function WorkspaceApp({ username, initialDate }: WorkspaceAppProps) {
  const workspace = useWorkspace(initialDate)
  const dayTasksCount = workspace.tasks.filter(
    (task) => task.date === workspace.currentDate
  ).length

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <TopHeader
        username={username}
        currentDate={workspace.currentDate}
        onDateChange={workspace.setCurrentDate}
        activeTab={workspace.activeTab}
        onTabChange={workspace.setActiveTab}
      />

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {workspace.activeTab === 'daily' && (
          <GanttView
            currentDate={workspace.currentDate}
            tasks={workspace.tasks}
            loading={workspace.loading}
            onDateChange={workspace.setCurrentDate}
            onAddTask={workspace.addTask}
            onOptimisticTaskPatch={workspace.updateTaskOptimistic}
            onCommitTaskPatch={workspace.commitTaskPatch}
            onDeleteTask={workspace.deleteTask}
          />
        )}

        {workspace.activeTab === 'overview' && (
          <section id="view-overview" className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-800">
                数据总览视图容器（{workspace.currentDate}）
              </h2>
              <p className="text-xs text-slate-500">
                当日任务 {dayTasksCount} 项 · 追踪习惯 {workspace.habits.length} 项
              </p>
            </div>
          </section>
        )}

        {workspace.activeTab === 'habits' && (
          <section id="view-habits" className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-800">
                习惯打卡视图容器（{workspace.currentDate}）
              </h2>
              <p className="text-xs text-slate-500">
                当前共配置 {workspace.habits.length} 项每日习惯
              </p>
            </div>
          </section>
        )}

        {workspace.activeTab === 'review' && (
          <section id="view-review" className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-800">
                Check &amp; Act 复盘视图容器（{workspace.currentDate}）
              </h2>
              <p className="text-xs text-slate-500">
                {workspace.review.wins || workspace.review.blockers || workspace.review.actNext
                  ? '已加载当日复盘记录'
                  : '当日暂无复盘记录'}
              </p>
            </div>
          </section>
        )}
      </main>

      <Toast message={workspace.toastMessage} />
    </div>
  )
}

export default WorkspaceApp
