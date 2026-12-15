import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getTableColumns } from 'drizzle-orm'
import { tasksTable, habitsTable, habitLogsTable, reviewsTable } from '@/db/schema'

describe('PostgreSQL init.sql and Drizzle schema alignment', () => {
  it('defines all 4 tables, cascade FK, unique constraints, indexes, and Chinese comments in sql/init.sql', () => {
    const sql = readFileSync(join(process.cwd(), 'sql/init.sql'), 'utf-8')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS tasks')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS habits')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS habit_logs')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS reviews')
    expect(sql).toContain('REFERENCES habits(id) ON DELETE CASCADE')
    expect(sql).toContain('uq_habit_logs_habit_date')
    expect(sql).toContain('uq_reviews_username_date')
    expect(sql).toContain('idx_tasks_username_date')
    expect(sql).toContain('idx_habits_username')
    expect(sql).toContain('idx_habit_logs_username_date')
    expect(sql).toContain("CHECK (category IN ('work', 'habit'))")
    expect(sql).toContain("CHECK (status IN ('planned', 'in_progress', 'done', 'deferred'))")
    expect(sql).toContain('COMMENT ON TABLE tasks')
    expect(sql).toContain('COMMENT ON TABLE habits')
    expect(sql).toContain('COMMENT ON TABLE habit_logs')
    expect(sql).toContain('COMMENT ON TABLE reviews')
    expect(sql).toContain('COMMENT ON COLUMN tasks.is_unplanned')
  })

  it('declares SET client_encoding = UTF8 in pure ASCII before BEGIN and before any non-ASCII bytes for Windows CP936 psql compatibility', () => {
    const sql = readFileSync(join(process.cwd(), 'sql/init.sql'), 'utf-8')
    expect(sql.startsWith('\uFEFF')).toBe(false)
    const encodingStmt = "SET client_encoding = 'UTF8';"
    const encodingIdx = sql.indexOf(encodingStmt)
    const beginIdx = sql.indexOf('BEGIN;')
    expect(encodingIdx).toBeGreaterThanOrEqual(0)
    expect(beginIdx).toBeGreaterThan(encodingIdx)
    const prefixBeforeEncoding = sql.slice(0, encodingIdx + encodingStmt.length)
    expect(/^[\x00-\x7F]+$/.test(prefixBeforeEncoding)).toBe(true)
  })

  it('aligns Drizzle table columns with sql/init.sql', () => {
    expect(Object.keys(getTableColumns(tasksTable))).toEqual(
      expect.arrayContaining([
        'id',
        'username',
        'date',
        'category',
        'isUnplanned',
        'title',
        'planStart',
        'planMinutes',
        'actualStart',
        'actualMinutes',
        'status',
        'planNote',
        'actualNote',
        'checkReason',
        'createdAt',
        'updatedAt',
      ])
    )
    expect(Object.keys(getTableColumns(habitsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'name', 'targetMinutes', 'sortOrder', 'createdAt'])
    )
    expect(Object.keys(getTableColumns(habitLogsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'habitId', 'date', 'done', 'actualMinutes', 'updatedAt'])
    )
    expect(Object.keys(getTableColumns(reviewsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'date', 'wins', 'blockers', 'actNext', 'updatedAt'])
    )

    const taskCols = getTableColumns(tasksTable)
    expect(taskCols.isUnplanned.name).toBe('is_unplanned')
    expect(taskCols.planStart.name).toBe('plan_start')
    expect(taskCols.planMinutes.name).toBe('plan_minutes')
    expect(taskCols.actualStart.name).toBe('actual_start')
    expect(taskCols.actualMinutes.name).toBe('actual_minutes')
    expect(taskCols.planNote.name).toBe('plan_note')
    expect(taskCols.actualNote.name).toBe('actual_note')
    expect(taskCols.checkReason.name).toBe('check_reason')

    const habitCols = getTableColumns(habitsTable)
    expect(habitCols.targetMinutes.name).toBe('target_minutes')
    expect(habitCols.sortOrder.name).toBe('sort_order')

    const habitLogCols = getTableColumns(habitLogsTable)
    expect(habitLogCols.habitId.name).toBe('habit_id')
    expect(habitLogCols.actualMinutes.name).toBe('actual_minutes')

    const reviewCols = getTableColumns(reviewsTable)
    expect(reviewCols.actNext.name).toBe('act_next')
  })
})
