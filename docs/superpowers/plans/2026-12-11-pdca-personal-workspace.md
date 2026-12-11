# 个人 PDCA 甘特图工作台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `D:\others\pdca` 构建基于 Next.js 15 + PostgreSQL + 配置文件账号密码鉴权的个人 PDCA 习惯追踪与工作总结全栈 Web 应用，并提供 PostgreSQL 初始化脚本与 Node.js standalone 轻量部署包。

**Architecture:** 采用 Next.js 15 App Router（开启 `output: 'standalone'`）单仓库全栈架构。服务端在 Node.js Runtime 下基于文件 `mtime` 动态热读取 `config/app.config.json`（管理 PostgreSQL 连接池与登录账号密码），通过 `jose` 签发 `HttpOnly` JWT Cookie 进行页面与 `/api/*` 鉴权；客户端通过 `useWorkspace` Hook 维护乐观更新状态，确保 24 小时双轨甘特图 60fps 拖拽体验并在松手时持久化至 PostgreSQL。

**Tech Stack:** Next.js 15, React 19, TypeScript 5 (`strict: true`), Tailwind CSS 3.4, Drizzle ORM (`drizzle-orm/node-postgres`), `pg`, `jose`, `bcryptjs`, `lucide-react`, `chart.js`, `vitest`.

**Spec:** `D:\others\pdca\docs\superpowers\specs\2026-12-11-pdca-personal-workspace-design.md`（视觉与交互基线：`D:\others\pdca\docs\prototype\pdca_personal_workspace.html`）

## Global Constraints

- 代码仓库根目录固定为 `D:\others\pdca`，运行环境为 Node.js `v22.x`、PostgreSQL `12+`，TypeScript 开启 `strict: true`，严禁使用 `any`、`as any`、`any[]`。
- 服务端配置文件固定为 `config/app.config.json`（可通过环境变量 `APP_CONFIG_PATH` 覆盖），必须在服务端运行时通过 `node:fs` 按文件 `mtime` 热读取，绝不可在构建期打包写死；`config/app.config.json` 必须列入 `.gitignore`，仓库提交 `config/app.config.example.json`。
- PostgreSQL 表结构唯一基准为 `sql/init.sql`（包含 `tasks`、`habits`、`habit_logs`、`reviews` 四张表，统一通过 `username` 字段隔离账号数据），`src/db/schema.ts` 必须与之严格对齐，禁止隐式自动改表。
- 「当日计划完成率」分母必须严格仅统计 `!task.isUnplanned` 的计划内任务；计划外耗时（`isUnplanned === true`）单独标注在耗时偏差与 Markdown 复盘报告中。
- 甘特图主容器高度必须保持 `min-h-[640px] h-[calc(100vh-195px)]`，支持 `00:00–24:00`（`1440` 分钟）完整时间轴与 `15` 分钟刻度吸附，首次加载日视图自动滚动聚焦至 `07:00`（`07:00–21:00` 视口）；拖拽平移与缩放过程中仅更新本地状态，仅在 `mouseup` / `touchend` 且发生位移时调用一次 `PATCH /api/tasks/[id]`。
- 部署目标为云服务器直接通过 Node.js / PM2 运行 Next.js `standalone` 产物，必须提供一键组装脚本输出含 `server.js`、静态资源、`config/app.config.example.json`、`sql/init.sql` 与 `ecosystem.config.cjs` 的轻量部署目录。

## Review Focus

1. **运行中热修改 `config/app.config.json` 登录密码**：修改配置文件中的账号密码并保存（文件 `mtime` 更新）后，无需重启进程，新密码应立即允许登录且旧密码立即失效（由 Task 2 `tests/config-auth.test.ts` 验证）。
2. **公网反代下连续输错密码暴力破解**：同一客户端 IP（优先解析 `x-forwarded-for` 首段）15 分钟内连续 5 次登录失败后，第 6 次即使输入正确密码也必须返回 `429 Too Many Requests`（由 Task 2 `tests/config-auth.test.ts` 验证）。
3. **甘特图拖拽越过 `00:00` 或 `24:00` 边界**：将 `23:30` 开始的任务向右拖拽或拉长至 `90` 分钟时，必须严格钳制在 `[0, 1440]` 分钟范围内（最小时长 `15` 分钟），不得出现 `24:30` 或负数时长（由 Task 3 `tests/date-metrics.test.ts` 验证）。
4. **多账号分别导入原型备份或恢复示例数据时的主键冲突**：原型 JSON 中的静态 ID（如 `'t1'`、`'h1'`）缺少 `isUnplanned` 字段且跨用户重复；导入与恢复示例数据时必须归一化缺省字段并为当前 `username` 生成独立主键（同时重映射 `habit_logs.habit_id`），且仅在事务内替换当前 `username` 的数据，绝不影响其他账号（由 Task 4 `tests/workspace-api.test.ts` 验证）。
5. **跨账号越权修改或删除任务/习惯**：携带已登录账号 A 的 Cookie 请求修改或删除账号 B 的 `taskId` / `habitId` 时，所有 SQL 必须携带 `AND username = $current` 条件并返回 `404`，账号 B 的记录毫发无损（由 Task 4 `tests/workspace-api.test.ts` 验证）。

---

### Task 1: 工程脚手架、PostgreSQL 初始化脚本 `sql/init.sql` 与核心类型/Schema

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `tailwind.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`
- Create: `config/app.config.example.json`
- Create: `sql/init.sql`
- Create: `src/types/pdca.ts`
- Create: `src/db/schema.ts`
- Test: `tests/schema-sql.test.ts`

**Interfaces:**
- Produces (`src/types/pdca.ts`):
  - `export type TaskCategory = 'work' | 'habit'`
  - `export type TaskStatus = 'planned' | 'in_progress' | 'done' | 'deferred'`
  - `export interface PdcaTask { id: string; date: string; category: TaskCategory; isUnplanned: boolean; title: string; planStart: string; planMinutes: number; actualStart: string; actualMinutes: number; status: TaskStatus; planNote: string; actualNote: string; checkReason: string }`
  - `export interface HabitLogEntry { done: boolean; actualMinutes: number }`
  - `export interface PdcaHabit { id: string; name: string; targetMinutes: number; logs: Record<string, HabitLogEntry> }`
  - `export interface DailyReview { wins: string; blockers: string; actNext: string }`
  - `export interface WorkspacePayload { date: string; tasks: PdcaTask[]; habits: PdcaHabit[]; review: DailyReview }`
  - `export interface BackupPayload { tasks: PdcaTask[]; habits: PdcaHabit[]; reviews: Record<string, DailyReview> }`
- Produces (`src/db/schema.ts`): Drizzle `pgTable` definitions `tasksTable`, `habitsTable`, `habitLogsTable`, `reviewsTable` matching `sql/init.sql` column names (`snake_case` in DB, camelCase properties in TS).

- [ ] **Step 1: 初始化 `package.json`、TypeScript、Next.js standalone、Tailwind、Vitest 与 `.gitignore` 并安装依赖**

`next.config.mjs` 必须启用 `output: 'standalone'`；`.gitignore` 必须包含 `node_modules/`, `.next/`, `dist-standalone/`, `config/app.config.json`, `*.tsbuildinfo`, `.env*.local`。安装依赖：`next@^15`, `react@^19`, `react-dom@^19`, `drizzle-orm`, `pg`, `jose`, `bcryptjs`, `lucide-react`, `chart.js` 及开发依赖 `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/pg`, `@types/bcryptjs`, `tailwindcss@^3.4`, `postcss`, `autoprefixer`, `vitest`.

- [ ] **Step 2: 编写失败测试 `tests/schema-sql.test.ts`**

```typescript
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
    expect(sql).toContain('COMMENT ON TABLE tasks')
  })

  it('aligns Drizzle table columns with sql/init.sql', () => {
    expect(Object.keys(getTableColumns(tasksTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'date', 'category', 'isUnplanned', 'title', 'planStart', 'planMinutes', 'actualStart', 'actualMinutes', 'status', 'planNote', 'actualNote', 'checkReason'])
    )
    expect(Object.keys(getTableColumns(habitsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'name', 'targetMinutes', 'sortOrder'])
    )
    expect(Object.keys(getTableColumns(habitLogsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'habitId', 'date', 'done', 'actualMinutes'])
    )
    expect(Object.keys(getTableColumns(reviewsTable))).toEqual(
      expect.arrayContaining(['id', 'username', 'date', 'wins', 'blockers', 'actNext'])
    )
  })
})
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npm test -- tests/schema-sql.test.ts`
Expected: FAIL（`sql/init.sql` 与 `@/db/schema` 尚未创建）

- [ ] **Step 4: 创建 `config/app.config.example.json`、`sql/init.sql`、`src/types/pdca.ts` 与 `src/db/schema.ts`**

严格按 Spec 5.1 与 5.2 实现 `config/app.config.example.json`、`sql/init.sql`（含 `CHECK` 约束、外键 `ON DELETE CASCADE`、唯一约束、索引与完整中文 `COMMENT ON TABLE / COLUMN`）、`src/types/pdca.ts` 和 `src/db/schema.ts`。

- [ ] **Step 5: 运行测试与类型检查确认通过**

Run: `npm test -- tests/schema-sql.test.ts && npx tsc --noEmit`
Expected: PASS，无 TypeScript 错误。

---

### Task 2: 运行时配置文件热加载、账号密码鉴权、防爆破限流与 Auth API

**Files:**
- Create: `src/lib/config.ts`
- Create: `src/lib/rate-limit.ts`
- Create: `src/lib/auth.ts`
- Create: `src/db/index.ts`
- Create: `src/app/api/auth/login/route.ts`
- Create: `src/app/api/auth/logout/route.ts`
- Create: `src/app/api/auth/me/route.ts`
- Create: `src/app/api/health/route.ts`
- Test: `tests/config-auth.test.ts`

**Interfaces:**
- Produces (`src/lib/config.ts`):
  - `export interface AppConfig { database: { host: string; port: number; database: string; user: string; password: string; ssl?: boolean; maxConnections?: number }; auth: { jwtSecret: string; sessionDays: number; cookieSecure: boolean; accounts: Array<{ username: string; password: string }> } }`
  - `export function loadAppConfig(customPath?: string): AppConfig`（检查文件 `statSync(path).mtimeMs`，仅当路径或 `mtimeMs` 变化时重新解析并校验必填项）
- Produces (`src/lib/rate-limit.ts`):
  - `export class LoginRateLimiter`（默认窗口 `15 * 60 * 1000` ms，最大失败次数 `5`）：`isBlocked(ip: string, now?: number): boolean`、`recordFailure(ip: string, now?: number): void`、`reset(ip: string): void`
  - `export function getClientIp(req: Request): string`
- Produces (`src/lib/auth.ts`):
  - `export const SESSION_COOKIE_NAME = 'pdca_session'`
  - `export async function verifyAccountCredentials(username: string, password: string, config?: AppConfig): Promise<boolean>`（兼容 `$2a$`/`$2b$` bcrypt 哈希与 `crypto.timingSafeEqual` 明文比对）
  - `export async function signSessionToken(username: string, config?: AppConfig): Promise<string>`
  - `export async function verifySessionToken(token: string, config?: AppConfig): Promise<{ username: string } | null>`
  - `export async function getSessionUser(): Promise<{ username: string } | null>`（Server Component 使用 `next/headers` `cookies()` 读取并校验）
  - `export async function requireApiUser(req: Request): Promise<{ username: string } | Response>`（未登录返回 `401` JSON `Response`）
- Produces (`src/db/index.ts`):
  - `export function getDb()`（基于 `loadAppConfig().database` 管理单例 `pg.Pool` 与 `drizzle(pool, { schema })`，当数据库连接配置变更时安全重建连接池）

- [ ] **Step 1: 编写失败测试 `tests/config-auth.test.ts`**

覆盖以下断言：
1. `loadAppConfig(tempFile)` 正确读取配置；当写入新密码并更新文件 `mtime` 后，`verifyAccountCredentials` 立即放行新密码并拒绝旧密码（Review Focus #1）。
2. `verifyAccountCredentials` 同时支持明文密码（长度不等或相等均常量时间安全比较不抛异常）与 `bcryptjs.hashSync` 生成的 `$2a$/$2b$` 哈希密码。
3. `signSessionToken` 与 `verifySessionToken` 正确签发和解析 `{ username }`，篡改签名或 `jwtSecret` 变更后返回 `null`。
4. `LoginRateLimiter` 在同一 IP 连续 5 次 `recordFailure` 后 `isBlocked(ip)` 返回 `true`（Review Focus #2），15 分钟窗口过后自动恢复为 `false`，登录成功调用 `reset(ip)` 清零计数。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/config-auth.test.ts`
Expected: FAIL（模块尚未实现）

- [ ] **Step 3: 实现 `src/lib/config.ts`、`src/lib/rate-limit.ts`、`src/lib/auth.ts`、`src/db/index.ts` 及 `/api/auth/*`、`/api/health` 接口**

- `POST /api/auth/login`：提取 IP -> 若 `isBlocked(ip)` 返回 `429`（提示“登录尝试过多，请 15 分钟后再试”）-> 校验账号密码 -> 失败则 `recordFailure(ip)` 并返回 `401` -> 成功则 `reset(ip)`，签发 JWT 并设置 `HttpOnly; SameSite=Lax; Path=/; Max-Age=sessionDays*86400` Cookie（根据 `config.auth.cookieSecure` 设置 `Secure`）。
- `POST /api/auth/logout`：清除 `pdca_session` Cookie。
- `GET /api/auth/me`：返回 `{ username }` 或 `401`。
- `GET /api/health`：返回 `{ ok: true }`。

- [ ] **Step 4: 运行测试与类型检查确认通过**

Run: `npm test -- tests/config-auth.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 3: PDCA 核心领域纯函数（24h/15m 时间换算、KPI 偏差、Streak、示例数据与 Markdown 报告）

**Files:**
- Create: `src/lib/date.ts`
- Create: `src/lib/pdca-metrics.ts`
- Create: `src/lib/demo-seed.ts`
- Test: `tests/date-metrics.test.ts`

**Interfaces:**
- Consumes: `src/types/pdca.ts`
- Produces (`src/lib/date.ts`):
  - `export const TOTAL_DAY_MINS = 1440`, `export const DEFAULT_VIEW_START_HOUR = 7`, `export const DEFAULT_VIEW_HOURS = 14`
  - `export function formatLocalDate(d?: Date): string`（本地时区 `YYYY-MM-DD`，绝不用 `toISOString().slice(0, 10)` 以免跨东八区凌晨差一天）
  - `export function addDays(dateStr: string, offset: number): string`
  - `export function getRecentDays(endDate: string, count: number): string[]`（如 `count=7` 返回 `[endDate-6, ..., endDate]`）
  - `export function timeToOffsetMins(timeStr: string): number`
  - `export function offsetMinsToTime(offset: number): string`（按 `15` 分钟四舍五入并钳制在 `[0, 1425]`）
  - `export function addMinsToTime(timeStr: string, mins: number): string`（钳制在 `[0, 1440]`，支持 `'24:00'` 结束显示）
  - `export function clampMovedStart(origOffset: number, duration: number, deltaMins: number): string`（钳制在 `[0, 1440 - duration]`）
  - `export function clampResizedDuration(startOffset: number, origDuration: number, deltaMins: number): number`（按 15m 步进钳制在 `[15, 1440 - startOffset]`）
- Produces (`src/lib/pdca-metrics.ts`):
  - `export function computeDayKpis(dayTasks: PdcaTask[], habits: PdcaHabit[], date: string)` -> `{ completionPct: number; donePlannedCount: number; plannedCount: number; unplannedCount: number; planMins: number; actualMins: number; unplannedMins: number; diffMins: number; habitDoneCount: number; habitTotalCount: number; habitPct: number }`
  - `export function computeHabitStreak(habit: PdcaHabit, currentDate: string): number`（从 `currentDate` 往前最多查 31 天；若 `currentDate` 当天尚未打卡但前一天已打卡，保留连续天数不归零，与原型 L1098-1107 逻辑一致）
  - `export function buildMarkdownReport(date: string, dayTasks: PdcaTask[], habits: PdcaHabit[], review: DailyReview): string`（章节依次为 `## 1. 计划内执行（Plan vs Do）`、`## 2. 计划外插入事项（Unplanned Do）`、`## 3. 习惯打卡情况`、`## 4. Check & Act（复盘与改进）`）
- Produces (`src/lib/demo-seed.ts`):
  - `export function buildDemoBackup(anchorDate: string): BackupPayload`（复刻原型 `buildSeedData()` 的全部示例任务、3 项习惯与当日复盘，日期锚定在 `anchorDate`）

- [ ] **Step 1: 编写失败测试 `tests/date-metrics.test.ts`**

覆盖以下断言：
1. `clampMovedStart` 与 `clampResizedDuration` 在 `23:30` 向右拖拽或拉伸 `90m` 时严格钳制在 `24:00`（`1440m`）以内，向左越过 `00:00` 时钳制在 `'00:00'`，最小时长不低于 `15` 分钟（Review Focus #3）。
2. `computeDayKpis`：当计划内任务 2 项（1 项 `done`、1 项 `in_progress`）且计划外任务 1 项（`done`，45m）时，`completionPct === 50`（绝不是 `67%`），`unplannedCount === 1`，`unplannedMins === 45`。
3. `computeHabitStreak`：昨日与前日 `done: true`、今日 `done: false` 时返回 `2`；今日也 `done: true` 时返回 `3`；昨日 `done: false`、今日 `done: false` 时返回 `0`。
4. `buildMarkdownReport` 包含有序的 `## 1.`、`## 2.`、`## 3.`、`## 4.` 四个二级标题，区分展示计划内与计划外事项。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/date-metrics.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 `src/lib/date.ts`、`src/lib/pdca-metrics.ts` 与 `src/lib/demo-seed.ts`**

严格对应接口签名与原型计算逻辑实现。

- [ ] **Step 4: 运行测试与类型检查确认通过**

Run: `npm test -- tests/date-metrics.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 4: PostgreSQL 数据仓储层与全套业务 API Route Handlers

**Files:**
- Create: `src/lib/repository.ts`
- Create: `src/app/api/workspace/route.ts`
- Create: `src/app/api/tasks/route.ts`
- Create: `src/app/api/tasks/[id]/route.ts`
- Create: `src/app/api/tasks/defer/route.ts`
- Create: `src/app/api/habits/route.ts`
- Create: `src/app/api/habits/[id]/route.ts`
- Create: `src/app/api/habits/[id]/logs/[date]/route.ts`
- Create: `src/app/api/reviews/[date]/route.ts`
- Create: `src/app/api/backup/export/route.ts`
- Create: `src/app/api/backup/import/route.ts`
- Create: `src/app/api/backup/seed-demo/route.ts`
- Test: `tests/workspace-api.test.ts`

**Interfaces:**
- Consumes: `src/types/pdca.ts`, `src/db/schema.ts`, `src/db/index.ts`, `src/lib/auth.ts`, `src/lib/date.ts`, `src/lib/demo-seed.ts`
- Produces (`src/lib/repository.ts`):
  - `export interface PdcaRepository`（定义 `getWorkspace(username, date)`、`createTask(username, input)`、`updateTask(username, id, patch)`、`deleteTask(username, id)`、`deferUnfinishedTasks(username, date)`、`createHabit(username, input)`、`deleteHabit(username, id)`、`upsertHabitLog(username, habitId, date, entry)`、`upsertReview(username, date, review)`、`exportBackup(username)`、`replaceWithBackup(username, payload)`）
  - `export function createPgRepository(db?: ReturnType<typeof getDb>): PdcaRepository`
  - `export function normalizeAndScopeBackup(username: string, raw: unknown): BackupPayload`（校验 JSON 格式，补齐原型历史 JSON 中缺失的 `isUnplanned: false` 与空备注字符串，并为任务与习惯生成 `${username}_${uuid}` 新主键以免不同用户导入同一份 JSON 发生 PostgreSQL 主键冲突）

- [ ] **Step 1: 编写失败测试 `tests/workspace-api.test.ts`**

覆盖以下断言：
1. 未携带有效会话 Cookie 访问 `/api/workspace`、`/api/tasks`、`/api/backup/export` 均返回 `401`。
2. `normalizeAndScopeBackup` 处理省略了 `isUnplanned` 且带固定 ID `'t1'`/`'h1'` 的原型 JSON 时，用户 `alice` 与用户 `bob` 生成的导入主键互不冲突，且 `habit.logs` 完整保留（Review Focus #4）。
3. 跨账号隔离：账号 `alice` 创建任务与习惯后，账号 `bob` 调用 `PATCH /api/tasks/[id]`、`DELETE /api/tasks/[id]`、`DELETE /api/habits/[id]`、`PUT /api/habits/[id]/logs/[date]` 均返回 `404`，`alice` 的数据保持不变（Review Focus #5）。
4. `deferUnfinishedTasks('alice', '2026-12-11')` 仅将当日 `planned` / `in_progress` 任务改为 `deferred` 并在 `'2026-12-12'` 生成 `status: 'planned'`、备注带 `[顺延自 2026-12-11]` 的新任务，已 `done` 的任务不顺延。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/workspace-api.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 `src/lib/repository.ts` 及全部 `/api/*` Route Handlers**

- 所有写操作使用严格输入校验（校验 `YYYY-MM-DD`、`category`、`status`、分钟数范围 `[0, 1440]`），不合法返回 `400`。
- `deferUnfinishedTasks` 与 `replaceWithBackup` 必须在 `db.transaction(...)` 中原子执行。
- Route Handlers 支持注入测试用 `PdcaRepository`（或通过工厂函数导出处理器），以便在无外部数据库进程时也能在单元测试中完整验证全部 HTTP 路由鉴权、状态码与多租户隔离逻辑。

- [ ] **Step 4: 运行测试与类型检查确认通过**

Run: `npm test -- tests/workspace-api.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 5: 登录页、顶部导航栏、`useWorkspace` 乐观状态管理与工作台外壳

**Files:**
- Create: `src/app/globals.css`, `src/app/layout.tsx`
- Create: `src/app/login/page.tsx`, `src/components/auth/LoginForm.tsx`
- Create: `src/app/page.tsx`
- Create: `src/components/ui/Toast.tsx`, `src/components/ui/ConfirmModal.tsx`
- Create: `src/components/layout/TopHeader.tsx`
- Create: `src/hooks/useWorkspace.ts`
- Create: `src/components/WorkspaceApp.tsx`
- Test: `tests/use-workspace.test.ts`

**Interfaces:**
- Consumes: `src/lib/auth.ts`, `src/lib/date.ts`, `src/types/pdca.ts`, `/api/*`
- Produces (`src/hooks/useWorkspace.ts`):
  - `export type ActiveTab = 'daily' | 'overview' | 'habits' | 'review'`
  - `export function useWorkspace(initialDate?: string)` 返回状态（`currentDate`, `setCurrentDate`, `activeTab`, `setActiveTab`, `tasks`, `habits`, `review`, `loading`, `toastMessage`, `showToast`）与操作方法（`addTask`, `updateTaskOptimistic` [本地立即生效，用于拖拽中], `commitTaskPatch` [松手发 `PATCH`，失败回滚并 Toast], `deleteTask`, `deferUnfinished`, `addHabit`, `deleteHabit`, `toggleHabitLog`, `saveReview`, `exportJson`, `importJson`, `resetDemoData`）

- [ ] **Step 1: 编写失败测试 `tests/use-workspace.test.ts`**

提取并测试 `useWorkspace` 内部的状态 reducer / 乐观回滚协调纯函数：验证乐观拖拽修改 `planStart` 后若服务端 `PATCH` 失败，能精确回滚至拖拽前快照并触发错误提示；验证 `toggleHabitLog` 本地乐观切换 `done` 与 `targetMinutes`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/use-workspace.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现全局样式、登录页、服务端鉴权入口、`TopHeader`、`Toast`、`ConfirmModal`、`useWorkspace` 与 `WorkspaceApp`**

- `src/app/page.tsx` 标记 `export const dynamic = 'force-dynamic'`，调用 `getSessionUser()`，未登录 `redirect('/login')`，已登录将 `username` 传给 `<WorkspaceApp username={user.username} />`。
- `src/app/login/page.tsx` 已登录时自动 `redirect('/')`；登录表单延续原型 `bg-slate-50` + `indigo-600` 圆角卡片视觉，清晰展示 `401`（账号或密码错误）与 `429`（限流锁定）错误提示。
- `TopHeader.tsx` 1:1 复刻原型顶部栏（Logo + 标题、前一天 / `<input type="date">` / 后一天 / 今天按钮、4 视图切换胶囊导航），并在右侧增加当前 `username` 标识与「退出登录」按钮。

- [ ] **Step 4: 运行测试与类型检查确认通过**

Run: `npm test -- tests/use-workspace.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 6: 甘特图 Plan/Do 主视图（24h 双轨拖拽/缩放、底部双轨框选创建、悬浮新增卡片、周甘特图与详情弹窗）

**Files:**
- Create: `src/components/gantt/GanttView.tsx`
- Create: `src/components/gantt/AddTaskPopover.tsx`
- Create: `src/components/gantt/DayGanttTimeline.tsx`
- Create: `src/components/gantt/WeekGanttGrid.tsx`
- Create: `src/components/gantt/TaskDetailModal.tsx`
- Create: `src/components/gantt/gantt-helpers.ts`
- Modify: `src/components/WorkspaceApp.tsx`（挂载 `<GanttView />`）
- Test: `tests/gantt-logic.test.ts`

**Interfaces:**
- Consumes: `src/types/pdca.ts`, `src/lib/date.ts`, `src/hooks/useWorkspace.ts`
- Produces (`src/components/gantt/gantt-helpers.ts`):
  - `export type GanttFilter = 'all' | 'work' | 'habit' | 'unplanned'`
  - `export function filterTasks(tasks: PdcaTask[], date: string, filter: GanttFilter): PdcaTask[]`（同时用于日甘特图与周甘特图，修复原型周视图下 `'unplanned'` 筛选失效问题）
  - `export function calcHourWidthPx(containerWidth: number, leftColPx?: number): number`（`Math.max(66, Math.floor((visibleWidth - 288) / 14))`）
  - `export function calcCreateRangeFromPointer(anchorOffset: number, currentOffset: number, moved: boolean): { startTime: string; minutes: number }`

- [ ] **Step 1: 编写失败测试 `tests/gantt-logic.test.ts`**

验证：
1. `filterTasks` 在 `filter === 'unplanned'` 时仅返回 `task.isUnplanned === true` 的任务（日视图与周视图行为一致），且按 `planStart || actualStart` 时间升序排列。
2. `calcCreateRangeFromPointer` 支持从右向左反向拖拽框选（自动取 `Math.min` 为起点、`Math.max(15, diff)` 为时长），未拖动单点点击默认生成 `45` 分钟时段。
3. `calcHourWidthPx(1240, 288)` 返回 `68`（14 小时正好铺满首屏视口），窄屏下保底 `66` px。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/gantt-logic.test.ts`
Expected: FAIL

- [ ] **Step 3: 完整实现甘特图视图组件族并接入 `WorkspaceApp.tsx`**

必须完整保留原型的每一项交互细节：
- 容器尺寸 `overflow-x-auto min-h-[640px] h-[calc(100vh-195px)] border border-slate-200 rounded-xl bg-white relative`；
- 左侧 `w-72 sticky left-0 z-20` 任务信息列（计划外任务淡玫瑰底 `bg-rose-50/30`）；
- `00:00–24:00` 24 列小时刻度，`h < 7 || h >= 21` 非核心时段浅灰底区分，首次进入日视图自动滚动到 `7 * hourPx`，点击「定位 07:00-21:00」平滑回中，按住时间表头左右拖动平移横向滚动条（兼容鼠标与触屏 `touch` 事件）；
- 每行上轨 `Plan` 条（靛蓝）、下轨 `Do` 条（正常翡翠绿、超时琥珀色、计划外玫瑰红；未记录时显示虚线 `+ 记录实际 Do` 按钮），支持整体拖拽平移与右侧拖拽手柄调整时长（拖动中调用 `updateTaskOptimistic`，松手若 `moved` 则调用 `commitTaskPatch`，未移动则打开 `TaskDetailModal`）；
- 底部常驻双轨拖拽创建行（上轨框选弹出计划内新建弹窗、下轨框选弹出计划外新建弹窗）；
- 右上角「+ 新增任务」Popover 卡片（支持切换「计划内 Plan」/「计划外 Do」，点击外部或按 `Escape` 关闭）；
- `WeekGanttGrid` 近 7 天周甘特图点击任意日期或任务胶囊切换至该日日甘特图。

- [ ] **Step 4: 运行测试与类型检查确认通过**

Run: `npm test -- tests/gantt-logic.test.ts && npx tsc --noEmit`
Expected: PASS

---

### Task 7: 数据总览视图、习惯打卡视图与 Check & Act 复盘视图（含 Chart.js 趋势图与备份迁移）

**Files:**
- Create: `src/components/overview/OverviewView.tsx`
- Create: `src/components/overview/ReportModal.tsx`
- Create: `src/components/habits/HabitsView.tsx`
- Create: `src/components/review/WeeklyHoursChart.tsx`
- Create: `src/components/review/ReviewView.tsx`
- Modify: `src/components/WorkspaceApp.tsx`（挂载全部 4 个视图）

**Interfaces:**
- Consumes: `src/types/pdca.ts`, `src/lib/pdca-metrics.ts`, `src/lib/date.ts`, `src/hooks/useWorkspace.ts`, `src/components/ui/ConfirmModal.tsx`

- [ ] **Step 1: 实现 `OverviewView.tsx` 与 `ReportModal.tsx`**

1:1 还原 4 张顶部卡片（当日计划完成率、计划 vs 实际耗时与偏差、今日习惯达成、快捷操作「生成复盘报告」与「未完成顺延明日」）及「当日任务状态明细」卡片网格；`ReportModal` 支持只读预览 Markdown 与一键复制到剪贴板（含 Clipboard API 与降级兼容）。

- [ ] **Step 2: 实现 `HabitsView.tsx`**

还原顶部新增每日习惯表单（习惯名称 + 目标分钟数，步进 5m）与近 7 天习惯连续追踪打卡矩阵表（点击方块切换打卡状态、展示 `computeHabitStreak` 连续天数徽章、右侧删除习惯按钮）。

- [ ] **Step 3: 实现 `WeeklyHoursChart.tsx` 与 `ReviewView.tsx` 并接入 `WorkspaceApp.tsx`**

- `WeeklyHoursChart.tsx` 使用 `chart.js` 绘制近 7 天「计划耗时 (小时)」（靛蓝）vs「实际耗时 (小时)」（翡翠绿）圆角柱状图，切换日期或任务变更时自动更新并在组件卸载时销毁实例防内存泄漏。
- `ReviewView.tsx` 实现当日三段式复盘表单（`Check 1` / `Check 2` / `Act`）及底部「数据存储与迁移」面板（导出 JSON、导入 JSON、恢复示例数据；其中「导入 JSON」与「恢复示例数据」必须先通过 `ConfirmModal` 二次确认后再执行覆盖）。

- [ ] **Step 4: 运行全量测试与严格类型检查**

Run: `npm test && npx tsc --noEmit`
Expected: 全部测试 PASS，零 TypeScript 错误。

---

### Task 8: Node.js Standalone 轻量部署打包脚本、PM2 配置与运维文档

**Files:**
- Create: `ecosystem.config.cjs`
- Create: `scripts/pack-standalone.mjs`
- Create: `README.md`
- Modify: `package.json`（添加 `"pack": "npm run build && node scripts/pack-standalone.mjs"` 脚本）
- Test: `tests/pack-standalone.test.ts`

**Interfaces:**
- Produces (`dist-standalone/` 构建产物结构，由 `npm run pack` 生成):
  - `dist-standalone/server.js`、`dist-standalone/package.json`、`dist-standalone/node_modules/`（来自 `.next/standalone`）
  - `dist-standalone/.next/static/`（来自 `.next/static`）
  - `dist-standalone/public/`（若存在 `public/`）
  - `dist-standalone/config/app.config.example.json`
  - `dist-standalone/sql/init.sql`
  - `dist-standalone/ecosystem.config.cjs`

- [ ] **Step 1: 编写失败测试 `tests/pack-standalone.test.ts`**

测试 `assembleStandaloneBundle(sourceRoot, outputDir)`（从 `scripts/pack-standalone.mjs` 导出）：给定模拟的 `.next/standalone`、`.next/static`、`config/app.config.example.json`、`sql/init.sql`、`ecosystem.config.cjs`，断言组装后目标目录完整包含上述文件且**绝对不会**把本地私有的 `config/app.config.json` 拷入发布包中（防止将开发机密码打进上传包）。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- tests/pack-standalone.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 `ecosystem.config.cjs`、`scripts/pack-standalone.mjs`、`package.json` `"pack"` 脚本与 `README.md`**

- `ecosystem.config.cjs` 配置 PM2 应用名 `pdca-workspace`、`script: 'server.js'`、默认 `PORT: 3000`、`HOST: '0.0.0.0'`、`NODE_ENV: 'production'`。
- `README.md` 详细说明：
  1. PostgreSQL 建库与执行 `psql -h <host> -U <user> -d <db> -f sql/init.sql`；
  2. 复制 `config/app.config.example.json` 为 `config/app.config.json` 并填写 PostgreSQL 连接信息与登录账号密码；
  3. 本地开发命令（`npm run dev`）与生产打包命令（`npm run pack`）；
  4. 云服务器首次 Node.js / PM2 部署及后续增量更新步骤（只需把十几 MB 的 `dist-standalone` 覆盖上传，保留服务器上的 `config/app.config.json`，执行 `pm2 reload pdca-workspace` 秒级生效）。

- [ ] **Step 4: 执行全量单元测试、生产构建与 Standalone 打包端到端验证**

Run: `npm test && npx tsc --noEmit && npm run pack`
Expected: 所有单元测试 PASS，`npx tsc --noEmit` 零报错，Next.js 生产构建成功且 `dist-standalone/server.js` 与静态资源组装完成。
