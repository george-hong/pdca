import { sql } from 'drizzle-orm'
import {
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core'
import type { TaskCategory, TaskStatus } from '@/types/pdca'

export const tasksTable = pgTable(
  'tasks',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    username: varchar('username', { length: 64 }).notNull(),
    date: char('date', { length: 10 }).notNull(),
    category: varchar('category', { length: 16 }).$type<TaskCategory>().notNull(),
    isUnplanned: boolean('is_unplanned').notNull().default(false),
    title: varchar('title', { length: 255 }).notNull(),
    planStart: varchar('plan_start', { length: 5 }).notNull().default(''),
    planMinutes: integer('plan_minutes').notNull().default(0),
    actualStart: varchar('actual_start', { length: 5 }).notNull().default(''),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    status: varchar('status', { length: 16 }).$type<TaskStatus>().notNull(),
    planNote: text('plan_note').notNull().default(''),
    actualNote: text('actual_note').notNull().default(''),
    checkReason: text('check_reason').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tasks_username_date').on(table.username, table.date),
    check('chk_tasks_category', sql`${table.category} IN ('work', 'habit')`),
    check('chk_tasks_status', sql`${table.status} IN ('planned', 'in_progress', 'done', 'deferred')`),
  ]
)

export const habitsTable = pgTable(
  'habits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    username: varchar('username', { length: 64 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    targetMinutes: integer('target_minutes').notNull().default(30),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_habits_username').on(table.username)]
)

export const habitLogsTable = pgTable(
  'habit_logs',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    username: varchar('username', { length: 64 }).notNull(),
    habitId: varchar('habit_id', { length: 64 })
      .notNull()
      .references(() => habitsTable.id, { onDelete: 'cascade' }),
    date: char('date', { length: 10 }).notNull(),
    done: boolean('done').notNull().default(false),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_habit_logs_habit_date').on(table.habitId, table.date),
    index('idx_habit_logs_username_date').on(table.username, table.date),
  ]
)

export const reviewsTable = pgTable(
  'reviews',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    username: varchar('username', { length: 64 }).notNull(),
    date: char('date', { length: 10 }).notNull(),
    wins: text('wins').notNull().default(''),
    blockers: text('blockers').notNull().default(''),
    actNext: text('act_next').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('uq_reviews_username_date').on(table.username, table.date)]
)

export type TaskRow = typeof tasksTable.$inferSelect
export type NewTaskRow = typeof tasksTable.$inferInsert
export type HabitRow = typeof habitsTable.$inferSelect
export type NewHabitRow = typeof habitsTable.$inferInsert
export type HabitLogRow = typeof habitLogsTable.$inferSelect
export type NewHabitLogRow = typeof habitLogsTable.$inferInsert
export type ReviewRow = typeof reviewsTable.$inferSelect
export type NewReviewRow = typeof reviewsTable.$inferInsert
