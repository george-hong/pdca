'use client'

import Chart from 'chart.js/auto'
import type { ChartConfiguration } from 'chart.js'
import { useEffect, useMemo, useRef } from 'react'
import { getRecentDays } from '@/lib/date'
import type { PdcaTask } from '@/types/pdca'

export const PLAN_BAR_COLOR = 'rgba(99, 102, 241, 0.75)'
export const ACTUAL_BAR_COLOR = 'rgba(16, 185, 129, 0.75)'
export const BAR_BORDER_RADIUS = 6

export interface WeeklyHoursSeries {
  days: string[]
  labels: string[]
  planHours: number[]
  actualHours: number[]
}

export function buildWeeklyHoursSeries(
  currentDate: string,
  tasks: PdcaTask[]
): WeeklyHoursSeries {
  const days = getRecentDays(currentDate, 7)
  const labels: string[] = []
  const planHours: number[] = []
  const actualHours: number[] = []

  for (const day of days) {
    labels.push(day.slice(5))
    const dayTasks = tasks.filter((task) => task.date === day)
    const planHrs =
      dayTasks.reduce((sum, task) => sum + (Number(task.planMinutes) || 0), 0) / 60
    const actualHrs =
      dayTasks.reduce((sum, task) => sum + (Number(task.actualMinutes) || 0), 0) / 60
    planHours.push(Number(planHrs.toFixed(2)))
    actualHours.push(Number(actualHrs.toFixed(2)))
  }

  return {
    days,
    labels,
    planHours,
    actualHours,
  }
}

export function buildWeeklyHoursChartConfig(
  series: WeeklyHoursSeries
): ChartConfiguration<'bar', number[], string> {
  return {
    type: 'bar',
    data: {
      labels: series.labels,
      datasets: [
        {
          label: '计划耗时 (小时)',
          data: series.planHours,
          backgroundColor: PLAN_BAR_COLOR,
          borderRadius: BAR_BORDER_RADIUS,
        },
        {
          label: '实际耗时 (小时)',
          data: series.actualHours,
          backgroundColor: ACTUAL_BAR_COLOR,
          borderRadius: BAR_BORDER_RADIUS,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          grid: {
            color: '#f1f5f9',
          },
        },
        x: {
          grid: {
            display: false,
          },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            boxWidth: 12,
            font: {
              size: 12,
            },
          },
        },
      },
    },
  }
}

export interface WeeklyHoursChartProps {
  currentDate: string
  tasks: PdcaTask[]
}

export function WeeklyHoursChart({ currentDate, tasks }: WeeklyHoursChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<Chart<'bar', number[], string> | null>(null)

  const series = useMemo(
    () => buildWeeklyHoursSeries(currentDate, tasks),
    [currentDate, tasks]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }

    if (chartRef.current) {
      chartRef.current.destroy()
      chartRef.current = null
    }

    const instance = new Chart(ctx, buildWeeklyHoursChartConfig(series))
    chartRef.current = instance

    return () => {
      instance.destroy()
      if (chartRef.current === instance) {
        chartRef.current = null
      }
    }
  }, [series])

  return (
    <div className="relative h-72">
      <canvas
        id="pdca-chart"
        ref={canvasRef}
        aria-label="近 7 天计划与实际耗时对比柱状图"
      />
    </div>
  )
}

export default WeeklyHoursChart
