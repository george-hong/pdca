'use client'

import { GanttView } from '@/components/gantt/GanttView'
import { HabitsView } from '@/components/habits/HabitsView'
import { TopHeader } from '@/components/layout/TopHeader'
import { OverviewView } from '@/components/overview/OverviewView'
import { ReviewView } from '@/components/review/ReviewView'
import { Toast } from '@/components/ui/Toast'
import { useWorkspace } from '@/hooks/useWorkspace'

export interface WorkspaceAppProps {
  username: string
  initialDate?: string
}

export function WorkspaceApp({ username, initialDate }: WorkspaceAppProps) {
  const workspace = useWorkspace(initialDate)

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
          <OverviewView
            currentDate={workspace.currentDate}
            tasks={workspace.tasks}
            habits={workspace.habits}
            review={workspace.review}
            onDeferUnfinished={workspace.deferUnfinished}
            onShowToast={workspace.showToast}
          />
        )}

        {workspace.activeTab === 'habits' && (
          <HabitsView
            currentDate={workspace.currentDate}
            habits={workspace.habits}
            onAddHabit={workspace.addHabit}
            onDeleteHabit={workspace.deleteHabit}
            onToggleHabitLog={workspace.toggleHabitLog}
          />
        )}

        {workspace.activeTab === 'review' && (
          <ReviewView
            currentDate={workspace.currentDate}
            tasks={workspace.tasks}
            review={workspace.review}
            onSaveReview={workspace.saveReview}
            onExportJson={workspace.exportJson}
            onImportJson={workspace.importJson}
            onResetDemoData={workspace.resetDemoData}
          />
        )}
      </main>

      <Toast message={workspace.toastMessage} />
    </div>
  )
}

export default WorkspaceApp
