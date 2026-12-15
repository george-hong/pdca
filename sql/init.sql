-- ============================================================================
-- Personal PDCA Workspace - PostgreSQL Idempotent Initialization Script
-- Compatible with PostgreSQL 12 ~ 17
-- Usage: psql -h 127.0.0.1 -U postgres -d pdca -f sql/init.sql
-- ============================================================================

SET client_encoding = 'UTF8';

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. tasks（甘特图任务与习惯排期表）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  category VARCHAR(16) NOT NULL CHECK (category IN ('work', 'habit')),
  is_unplanned BOOLEAN NOT NULL DEFAULT FALSE,
  title VARCHAR(255) NOT NULL,
  plan_start VARCHAR(5) NOT NULL DEFAULT '',
  plan_minutes INTEGER NOT NULL DEFAULT 0,
  actual_start VARCHAR(5) NOT NULL DEFAULT '',
  actual_minutes INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL CHECK (status IN ('planned', 'in_progress', 'done', 'deferred')),
  plan_note TEXT NOT NULL DEFAULT '',
  actual_note TEXT NOT NULL DEFAULT '',
  check_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_username_date ON tasks (username, date);

COMMENT ON TABLE tasks IS '甘特图任务与习惯排期表（包含计划内 Plan 与计划外突发事项 Unplanned Do）';
COMMENT ON COLUMN tasks.id IS '任务唯一主键 ID';
COMMENT ON COLUMN tasks.username IS '所属登录用户名（关联服务端配置文件 auth.accounts 中的 username）';
COMMENT ON COLUMN tasks.date IS '任务所属日期（格式 YYYY-MM-DD）';
COMMENT ON COLUMN tasks.category IS '任务分类：work=工作事项，habit=习惯排期';
COMMENT ON COLUMN tasks.is_unplanned IS '是否为计划外突发事项（true=计划外 Do，不计入当日计划完成率分母）';
COMMENT ON COLUMN tasks.title IS '任务标题';
COMMENT ON COLUMN tasks.plan_start IS '计划开始时间（格式 HH:mm，计划外事项为空字符串）';
COMMENT ON COLUMN tasks.plan_minutes IS '计划耗时（分钟，按 15 分钟刻度）';
COMMENT ON COLUMN tasks.actual_start IS '实际开始时间（格式 HH:mm，未开始为空字符串）';
COMMENT ON COLUMN tasks.actual_minutes IS '实际耗时（分钟，按 15 分钟刻度）';
COMMENT ON COLUMN tasks.status IS '任务状态：planned=计划中，in_progress=进行中，done=已完成，deferred=已顺延';
COMMENT ON COLUMN tasks.plan_note IS '计划备注与预期产出说明（Plan 备注）';
COMMENT ON COLUMN tasks.actual_note IS '实际执行产出记录（Do 备注）';
COMMENT ON COLUMN tasks.check_reason IS '计划与实际偏差原因分析（Check 原因）';
COMMENT ON COLUMN tasks.created_at IS '创建时间';
COMMENT ON COLUMN tasks.updated_at IS '最后更新时间';

-- ----------------------------------------------------------------------------
-- 2. habits（每日习惯定义表）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS habits (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  target_minutes INTEGER NOT NULL DEFAULT 30,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_habits_username ON habits (username);

COMMENT ON TABLE habits IS '每日习惯定义表';
COMMENT ON COLUMN habits.id IS '习惯唯一主键 ID';
COMMENT ON COLUMN habits.username IS '所属登录用户名';
COMMENT ON COLUMN habits.name IS '习惯名称';
COMMENT ON COLUMN habits.target_minutes IS '每日目标投入时长（分钟）';
COMMENT ON COLUMN habits.sort_order IS '习惯展示排序权重（升序）';
COMMENT ON COLUMN habits.created_at IS '创建时间';

-- ----------------------------------------------------------------------------
-- 3. habit_logs（习惯每日打卡记录表）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS habit_logs (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  habit_id VARCHAR(64) NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date CHAR(10) NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  actual_minutes INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_habit_logs_habit_date UNIQUE (habit_id, date)
);

CREATE INDEX IF NOT EXISTS idx_habit_logs_username_date ON habit_logs (username, date);

COMMENT ON TABLE habit_logs IS '习惯每日打卡记录表（删除习惯时级联清理打卡记录）';
COMMENT ON COLUMN habit_logs.id IS '打卡记录唯一主键 ID';
COMMENT ON COLUMN habit_logs.username IS '所属登录用户名';
COMMENT ON COLUMN habit_logs.habit_id IS '关联习惯 ID（外键关联 habits.id，级联删除）';
COMMENT ON COLUMN habit_logs.date IS '打卡日期（格式 YYYY-MM-DD）';
COMMENT ON COLUMN habit_logs.done IS '当日是否已完成打卡';
COMMENT ON COLUMN habit_logs.actual_minutes IS '当日实际投入时长（分钟）';
COMMENT ON COLUMN habit_logs.updated_at IS '最后更新时间';

-- ----------------------------------------------------------------------------
-- 4. reviews（每日 Check & Act 复盘表）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reviews (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  date CHAR(10) NOT NULL,
  wins TEXT NOT NULL DEFAULT '',
  blockers TEXT NOT NULL DEFAULT '',
  act_next TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reviews_username_date UNIQUE (username, date)
);

COMMENT ON TABLE reviews IS '每日 Check & Act 结构化复盘表（每账号每日唯一一条记录）';
COMMENT ON COLUMN reviews.id IS '复盘记录唯一主键 ID';
COMMENT ON COLUMN reviews.username IS '所属登录用户名';
COMMENT ON COLUMN reviews.date IS '复盘所属日期（格式 YYYY-MM-DD）';
COMMENT ON COLUMN reviews.wins IS 'Check 1：当日关键成果与亮点';
COMMENT ON COLUMN reviews.blockers IS 'Check 2：时间偏差原因、卡点与干扰因素';
COMMENT ON COLUMN reviews.act_next IS 'Act：明日改进措施与行动计划';
COMMENT ON COLUMN reviews.updated_at IS '最后更新时间';

COMMIT;
