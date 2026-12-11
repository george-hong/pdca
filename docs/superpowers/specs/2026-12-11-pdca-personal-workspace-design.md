# 个人 PDCA 习惯追踪与工作总结工作台 — 架构设计文档（v2）

- **日期**：2026-12-11
- **仓库目录**：`D:\others\pdca`
- **交互与视觉基线**：`docs/prototype/pdca_personal_workspace.html`、`docs/prototype/HANDOFF_ANTIGRAVITY.md`

---

## 1. 背景与立项动机（Intent & Why）

本项目旨在将已确认交互逻辑的单文件原型（`pdca_personal_workspace.html`）正式工程化为一个**部署在公网、通过配置文件管理账号密码、基于 PostgreSQL 持久化存储的个人 PDCA（Plan-Do-Check-Act）全栈 Web 应用**。

核心解决以下痛点：
1. **直观呈现计划与执行的时间偏差**：传统待办清单无法反映开始时间推迟与耗时预估误差。通过 **24 小时时间轴双轨甘特图**（上轨靛蓝 `Plan` vs 下轨绿/琥珀色 `Do`），支持按 15 分钟刻度直接拖拽平移与缩放，让预估与实际投入的偏差一目了然。
2. **科学记录突发插单（计划外事项 `Unplanned Do`）**：日常工作中临时会议、线上排障等插单频繁。通过玫瑰色标识的「计划外 Do」直接记录实际执行时段，在**当日计划完成率**中不计入计划分母（避免失真），在**耗时偏差**与 **Markdown 复盘报告**中单独统计与展示。
3. **打通工作执行、习惯养成与每日复盘闭环**：在同一工作台内集成「工作排期 + 近 7 天习惯连续打卡（Streak） + 三段式 Check & Act 复盘 + 未完成任务一键顺延明日 + Markdown 总结报告生成」。
4. **解决单文件 `localStorage` 原型的多端与持久化瓶颈**：升级为 PostgreSQL 服务端数据库持久化 + 配置文件账号密码鉴权，实现在公网多台设备（办公室电脑、家用电脑、移动浏览器）随时安全同步访问，并兼容原型的 JSON 备份导入/导出。

---

## 2. 目标、非目标与反目标（Goals, Non-Goals & Anti-Goals）

### 2.1 目标（Goals）
- **配置文件驱动的账号密码与数据库连接**：
  - 提供独立的服务端运行时配置文件（`config/app.config.json`，附带 `config/app.config.example.json`），集中配置 **PostgreSQL 数据库连接信息** 与 **系统登录账号密码列表**（运行时动态读取，修改配置无需重新编译前端代码）。
  - 提供独立登录页，基于 `HttpOnly` 签名 Cookie 进行会话鉴权；无公开注册入口，杜绝公网陌生人注册刷库；所有业务数据按登录 `username` 隔离。
- **PostgreSQL 存储与标准初始化 SQL 脚本**：
  - 使用 PostgreSQL 作为唯一持久化数据库。
  - 提供完整、幂等、带中文注释的 PostgreSQL 初始化脚本 `sql/init.sql`（可直接通过 `psql`、Navicat/DBeaver 或 Docker Postgres 初始化目录执行）。
- **1:1 还原原型 4 大视图与核心交互**：
  1. **甘特图 Plan/Do（主视图）**：24 小时完整时间轴（默认自动滚动定位至 `07:00–21:00`，非核心时段浅灰底区分，支持时间表头抓手平移与一键回中）；双轨 15 分钟吸附拖拽平移与右侧边缘调整时长；右上角「+ 新增任务」悬浮卡片（Popover）；底部常驻双轨拖拽框选创建行（上轨创建计划内 Plan、下轨记录计划外 Do）；日甘特图 / 近 7 天周甘特图切换；分类筛选（全部 / 工作 / 习惯 / `计划外`）。
  2. **数据总览（独立视图）**：当日计划完成率（仅计划内任务为分母）、计划 vs 实际总耗时与偏差（注明计划外耗时）、今日习惯达成率、当日任务状态明细卡片，以及「生成复盘报告（Markdown 预览与一键复制）」「未完成顺延明日」快捷操作。
  3. **习惯打卡**：新增每日习惯（名称 + 目标分钟数）、近 7 天打卡网格点击切换、连续打卡天数（Streak）统计与习惯删除。
  4. **Check & Act 复盘**：近 7 天计划 vs 实际耗时对比柱状图（Chart.js）、当日三段式结构化复盘（Check 1 关键成果 / Check 2 偏差卡点 / Act 下步改进）、JSON 备份导出与导入、恢复示例数据。

### 2.2 非目标（Non-Goals）
- 不做数据库端用户注册、找回密码、网页端改密（账号密码统一以服务端配置文件为唯一真实数据源）。
- 不做多用户协同指派、共享看板或复杂 RBAC 角色权限。
- 不开发原生 App（保持与原型一致的响应式 Web 体验即可）。

### 2.3 反目标（Anti-Goals — 即使功能可用也视为失败的情况）
- **严禁压缩甘特图纵向视口高度**：主视图甘特图容器必须保持全屏高占比（`min-h-[640px] h-[calc(100vh-195px)]`），绝不把 KPI 卡片或常驻大表单塞回甘特图上方。
- **严禁拖拽卡顿**：甘特图拖拽（平移/缩放）过程必须在前端本地状态中实时乐观更新（60fps），仅在松开鼠标/手指（`mouseup` / `touchend`）且发生实际位移时发起一次后端持久化请求，绝不在 `mousemove` 中频繁发请求。
- **严禁把计划外事项混入计划完成率分母**：「当日计划完成率」分母必须严格为 `!isUnplanned` 的计划内任务。
- **严禁把配置文件打包写死在构建产物中**：配置文件必须在服务端运行时从磁盘路径读取（支持 Docker 挂载外部配置文件直接修改生效），且配置文件本身加入 `.gitignore` 防止真实密码误提交 Git。

---

## 3. 环境与工程约束（Constraints）

- **代码仓库路径**：`D:\others\pdca`（已初始化 Git 仓库）。
- **本机与目标运行环境**：Node.js `v22.x`、npm `10.x`、Docker `29.x`、PostgreSQL `14+`（兼容 PostgreSQL 12~17）。
- **真实日期修正**：原型中 `getTodayStr()` 硬编码了 `'2026-12-04'` 用于演示；正式工程以客户端本地时区的真实今日日期（`YYYY-MM-DD`）作为默认日期，同时保留「恢复示例数据」功能（按当前选中日期动态生成演示数据）。

---

## 4. 备选架构对比与选型结论（Approaches）

在规划阶段共评估了 4 套架构方案：

1. **方案 A（已选定）：Next.js (App Router) + TypeScript + Tailwind CSS + Drizzle ORM + PostgreSQL**
   - **取舍**：单仓库、单进程全栈架构；一套代码同时承载 React 组件化界面与 `/api/*` 服务端接口，使用纯 JS 的 `pg`（`node-postgres`）连接池直连 PostgreSQL，无跨平台原生编译问题，配合显式 `sql/init.sql` 建表，运维清晰透明。
2. **方案 B（未选）：Vue 3 (Nuxt 3 或 Vite + Hono) + Tailwind CSS**
3. **方案 C（未选）：纯前端 SPA + Supabase 云端 BaaS**
4. **方案 D（未选）：Vue 3 前端 + Python FastAPI 后端**

**用户明确决策记录**：
- 独立新建项目位于 `D:\others\pdca` 并使用 Git 管理；
- 选定 **方案 A（Next.js 全栈架构）**；
- 公网部署，**账号密码放在配置文件中**；
- **数据库使用 PostgreSQL**，且**必须提供数据库初始化脚本**；
- **服务器使用 Node.js 直接部署运行**（采用 Next.js `standalone` 极简产物 + PM2/Node 启动脚本，每次发版仅需上传十几 MB 编译包，无需打包 Docker 镜像）。

---

## 5. 系统详细架构设计

### 5.1 技术栈选型明细
- **全栈框架**：`Next.js 15`（App Router，开启 `output: 'standalone'` 便于构建轻量 Docker 镜像）+ `React 19` + `TypeScript 5`（开启 `strict: true`）。
- **样式与视觉**：`Tailwind CSS v3.4` + `lucide-react` + `chart.js`（1:1 保持原型配色与卡片视觉）。
- **PostgreSQL 驱动与 ORM**：`pg`（`node-postgres` 连接池）+ `drizzle-orm/node-postgres`
  - 表结构严格对齐 `sql/init.sql`，不做黑盒隐式改表。
- **运行时配置与鉴权设计**：
  - **配置文件位置 `[Builder's Call]`**：默认读取项目根目录下的 `config/app.config.json`（可通过环境变量 `APP_CONFIG_PATH` 指定自定义路径；仓库内提交 `config/app.config.example.json` 模板，真实 `config/app.config.json` 加入 `.gitignore`）。
  - **配置文件结构示例**：
    ```json
    {
      "database": {
        "host": "127.0.0.1",
        "port": 5432,
        "database": "pdca",
        "user": "postgres",
        "password": "your_pg_password",
        "ssl": false,
        "maxConnections": 10
      },
      "auth": {
        "jwtSecret": "replace-with-a-long-random-secret-key",
        "sessionDays": 30,
        "cookieSecure": false,
        "accounts": [
          {
            "username": "admin",
            "password": "your_login_password"
          }
        ]
      }
    }
    ```
    *说明*：`auth.accounts` 支持配置 1 个或多个账号（支持明文密码直接配置，也兼容 `$2a$ / $2b$` 开头的 bcrypt 哈希密码）；登录校验时在服务端运行时读取配置文件进行常量时间安全比对，修改账号密码后无需重新构建镜像。`cookieSecure` 默认 `false` 以兼容初期纯 `http://IP:端口` 访问，配置 HTTPS 域名后可改为 `true`。
  - **会话与防爆破**：登录成功后使用 `jose` 签发 HS256 JWT，写入 `HttpOnly; SameSite=Lax; Path=/` Cookie；内置基于内存滑动窗口的登录防暴力破解限流（同一 IP 15 分钟内连续输错 5 次临时锁定 15 分钟，返回 `429`）。

### 5.2 PostgreSQL 数据库表结构与初始化脚本（`sql/init.sql`）

提供幂等初始化脚本 `sql/init.sql`（包含建表、主键、外键级联、唯一约束、复合索引及完整中文 `COMMENT` 注释），共 **4 张业务表**（因账号密码由配置文件托管，无需 `users` 表，所有业务表直接通过 `username` 字段隔离不同账号的数据）：

1. **`tasks`（甘特图任务与习惯排期表）**
   - `id`: `VARCHAR(64) PRIMARY KEY`
   - `username`: `VARCHAR(64) NOT NULL`（关联配置文件中的登录用户名）
   - `date`: `CHAR(10) NOT NULL`（格式 `YYYY-MM-DD`）
   - `category`: `VARCHAR(16) NOT NULL CHECK (category IN ('work', 'habit'))`
   - `is_unplanned`: `BOOLEAN NOT NULL DEFAULT FALSE`
   - `title`: `VARCHAR(255) NOT NULL`
   - `plan_start`: `VARCHAR(5) NOT NULL DEFAULT ''`（`HH:mm` 或空字符串）
   - `plan_minutes`: `INTEGER NOT NULL DEFAULT 0`
   - `actual_start`: `VARCHAR(5) NOT NULL DEFAULT ''`（`HH:mm` 或空字符串）
   - `actual_minutes`: `INTEGER NOT NULL DEFAULT 0`
   - `status`: `VARCHAR(16) NOT NULL CHECK (status IN ('planned', 'in_progress', 'done', 'deferred'))`
   - `plan_note`: `TEXT NOT NULL DEFAULT ''`
   - `actual_note`: `TEXT NOT NULL DEFAULT ''`
   - `check_reason`: `TEXT NOT NULL DEFAULT ''`
   - `created_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - *索引*：`idx_tasks_username_date ON tasks (username, date)`

2. **`habits`（每日习惯定义表）**
   - `id`: `VARCHAR(64) PRIMARY KEY`
   - `username`: `VARCHAR(64) NOT NULL`
   - `name`: `VARCHAR(255) NOT NULL`
   - `target_minutes`: `INTEGER NOT NULL DEFAULT 30`
   - `sort_order`: `INTEGER NOT NULL DEFAULT 0`
   - `created_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - *索引*：`idx_habits_username ON habits (username)`

3. **`habit_logs`（习惯每日打卡记录表）**
   - `id`: `VARCHAR(64) PRIMARY KEY`
   - `username`: `VARCHAR(64) NOT NULL`
   - `habit_id`: `VARCHAR(64) NOT NULL REFERENCES habits(id) ON DELETE CASCADE`
   - `date`: `CHAR(10) NOT NULL`（格式 `YYYY-MM-DD`）
   - `done`: `BOOLEAN NOT NULL DEFAULT FALSE`
   - `actual_minutes`: `INTEGER NOT NULL DEFAULT 0`
   - `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - *唯一约束*：`uq_habit_logs_habit_date UNIQUE (habit_id, date)`
   - *索引*：`idx_habit_logs_username_date ON habit_logs (username, date)`

4. **`reviews`（每日 Check & Act 复盘表）**
   - `id`: `VARCHAR(64) PRIMARY KEY`
   - `username`: `VARCHAR(64) NOT NULL`
   - `date`: `CHAR(10) NOT NULL`（格式 `YYYY-MM-DD`）
   - `wins`: `TEXT NOT NULL DEFAULT ''`
   - `blockers`: `TEXT NOT NULL DEFAULT ''`
   - `act_next`: `TEXT NOT NULL DEFAULT ''`
   - `updated_at`: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - *唯一约束*：`uq_reviews_username_date UNIQUE (username, date)`

### 5.3 服务端 API 与鉴权拦截设计（Node.js Runtime）

由于 Next.js Edge Middleware 不支持直接通过 `fs` 读取磁盘上的 `config/app.config.json`，鉴权校验统一在 **Node.js Runtime** 中完成（确保用户只需维护一份 `config/app.config.json`，无需额外在环境变量重复配密钥）：
- **页面级守卫**：首页 `src/app/page.tsx`（动态 Server Component）通过 `getSessionUser()` 读取 `config/app.config.json` 中的 `jwtSecret` 校验 Cookie 签名，未登录或签名失效时直接 `redirect('/login')`；已登录访问 `/login` 时自动跳回 `/`。
- **API 级守卫**：除 `/api/auth/login` 与 `/api/health` 外，所有 `/api/*` Route Handlers 统一通过 `requireApiAuth()` 校验会话并提取 `username`，未登录统一返回 `401`。

- **鉴权模块**
  - `POST /api/auth/login`：读取配置文件校验账号密码与 IP 限流，签发 `HttpOnly` 会话 Cookie。
  - `POST /api/auth/logout`：清除会话 Cookie。
  - `GET /api/auth/me`：返回当前登录 `username`。
- **工作台聚合查询**
  - `GET /api/workspace?date=YYYY-MM-DD`：一次返回当前登录用户的：
    - `[date - 6d, date]` 近 7 天的 `tasks`（供日甘特图、周甘特图、数据总览 KPI、近 7 天柱状图使用）；
    - 全部 `habits` 及其 `[date - 35d, date]` 范围内的 `habit_logs`（供近 7 天打卡网格及连续打卡 Streak 计算使用）；
    - `date` 当日的 `review` 记录。
- **任务 CRUD 与顺延**
  - `POST /api/tasks`：创建计划内或计划外任务。
  - `PATCH /api/tasks/[id]`：更新任务（甘特图拖拽松手保存、快速记录实际 Do、任务详情弹窗保存）。
  - `DELETE /api/tasks/[id]`：删除任务。
  - `POST /api/tasks/defer`：输入 `{ date: 'YYYY-MM-DD' }`，在 PostgreSQL 事务中将该日所有未完成（`planned` / `in_progress`）任务标记为 `deferred`，并在次日生成附带 `[顺延自 YYYY-MM-DD]` 备注的新计划任务。
- **习惯与打卡**
  - `POST /api/habits`：新增每日习惯。
  - `DELETE /api/habits/[id]`：删除习惯（PostgreSQL 外键级联清理打卡日志）。
  - `PUT /api/habits/[id]/logs/[date]`：`INSERT ... ON CONFLICT (habit_id, date) DO UPDATE` 幂等更新打卡状态。
- **当日复盘**
  - `PUT /api/reviews/[date]`：`INSERT ... ON CONFLICT (username, date) DO UPDATE` 保存当日三段式复盘。
- **备份导入导出与演示数据**
  - `GET /api/backup/export`：导出当前账号全量数据为与原型完全兼容的 JSON 格式。
  - `POST /api/backup/import`：在 PostgreSQL 事务中导入上述 JSON 到当前账号下（前端二次确认）。
  - `POST /api/backup/seed-demo`：在 PostgreSQL 事务中按传入日期重置当前账号为示例数据（前端二次确认）。

### 5.4 项目目录结构

```text
D:\others\pdca
├── config/
│   ├── app.config.example.json     # 配置文件模板（提交到 Git）
│   └── app.config.json             # 真实数据库与登录账号密码配置（加入 .gitignore）
├── sql/
│   └── init.sql                    # PostgreSQL 完整初始化脚本（建表、约束、索引、注释）
├── docs/
│   ├── prototype/                  # 原始 HTML 原型与交接说明基线
│   └── superpowers/specs/          # 架构设计文档与实施计划
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── login/page.tsx          # 账号密码登录页
│   │   ├── page.tsx                # PDCA 工作台主页
│   │   └── api/                    # Route Handlers (auth / workspace / tasks / habits / reviews / backup / health)
│   ├── components/
│   │   ├── layout/TopHeader.tsx    # 顶部栏（日期切换、4 视图 Tab、当前用户名与退出登录）
│   │   ├── gantt/                  # GanttView / DayGanttTimeline / WeekGanttGrid / AddTaskPopover / TaskDetailModal
│   │   ├── overview/               # OverviewView / ReportModal
│   │   ├── habits/HabitsView.tsx
│   │   ├── review/                 # ReviewView / WeeklyHoursChart
│   │   └── ui/Toast.tsx
│   ├── db/
│   │   ├── index.ts                # 读取配置文件初始化 pg Pool 与 Drizzle 实例
│   │   └── schema.ts               # 与 sql/init.sql 严格对齐的 Drizzle 表定义
│   ├── lib/
│   │   ├── config.ts               # 服务端运行时读取与校验 config/app.config.json
│   │   ├── auth.ts                 # 登录比对、JWT Cookie 签发校验、防爆破限流
│   │   ├── date.ts                 # 本地日期与 15 分钟刻度换算
│   │   ├── pdca-metrics.ts         # KPI、偏差、Streak、Markdown 报告生成纯函数
│   │   └── demo-seed.ts            # 示例数据生成
├── scripts/
│   └── pack-standalone.mjs         # 一键组装 Next.js standalone 轻量部署包脚本
└── ecosystem.config.cjs            # 服务器 Node.js / PM2 生产启动配置
```

### 5.5 对原型细节的保留与微小修正
1. **周甘特图支持「计划外」筛选**：修正原型周视图切到「计划外」筛选不匹配的问题。
2. **Markdown 复盘报告章节序号修正**：修正原型报告重复的 `## 2.` 为 `## 1. ~ ## 4.`。
3. **覆盖型操作增加二次确认**：「导入 JSON」与「恢复示例数据」增加确认弹窗，防止误覆盖 PostgreSQL 中的真实数据。

---

## 6. 留给实现阶段的具体工程细节（Left to the Builder）

- `config/app.config.json` 文件变更热读取（基于文件 `mtime` 缓存，编辑服务器配置文件保存后无需重启容器即可生效新密码）；
- 前端 `useWorkspace` 状态管理与乐观更新/失败回滚封装；
- 核心纯函数与接口的自动化测试组织。
