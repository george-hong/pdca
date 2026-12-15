# 个人 PDCA 习惯追踪与工作总结工作台

基于 Next.js 15（App Router）+ TypeScript + PostgreSQL + Drizzle ORM 构建的个人 PDCA（Plan-Do-Check-Act）每日甘特图、习惯打卡与复盘总结工作台。

采用 **Node.js Standalone + PM2** 轻量部署方案，无需在生产服务器安装完整依赖树或执行构建，打包产物仅包含最小化运行时（`dist-standalone/`）。

---

## 目录结构说明

- `src/`：前端页面、组件与后端 API Route Handlers
- `config/app.config.example.json`：运行时配置文件模板
- `config/app.config.json`：本地/线上私有配置文件（已加入 `.gitignore`，**不会**打入部署包）
- `sql/init.sql`：PostgreSQL 幂等建表与索引初始化脚本
- `ecosystem.config.cjs`：PM2 进程守护配置
- `scripts/pack-standalone.mjs`：Standalone 轻量部署打包脚本

---

## 1. 初始化 PostgreSQL 数据库

确保 PostgreSQL（12 ~ 17）已启动并创建目标数据库（例如 `pdca`）：

```bash
psql -h <host> -U <user> -d postgres -c "CREATE DATABASE pdca;"
```

执行幂等初始化脚本创建 `tasks`、`habits`、`habit_logs`、`reviews` 四张表及索引：

```bash
psql -h <host> -U <user> -d <db> -f sql/init.sql
```

示例：

```bash
psql -h 127.0.0.1 -U postgres -d pdca -f sql/init.sql
```

> `sql/init.sql` 使用 `CREATE TABLE IF NOT EXISTS` 与 `CREATE INDEX IF NOT EXISTS`，可安全重复执行。

---

## 2. 准备运行时配置文件

将模板复制为实际配置文件：

```bash
cp config/app.config.example.json config/app.config.json
```

编辑 `config/app.config.json`，填写 PostgreSQL 连接信息与登录账号密码：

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

关键字段说明：
- `database.*`：PostgreSQL 主机、端口、库名、用户名、密码、`ssl`（云数据库如需 TLS 可设 `true`）及连接池上限 `maxConnections`。
- `auth.jwtSecret`：用于签名会话 Cookie 的随机密钥，生产环境请替换为足够长的随机字符串。
- `auth.sessionDays`：登录会话有效天数（默认 `30`）。
- `auth.cookieSecure`：仅 HTTP 本地/内网访问设为 `false`；若通过 HTTPS 域名访问，建议设为 `true`。
- `auth.accounts`：允许登录的账号列表；数据按 `username` 隔离。

> 提示：应用默认读取工作目录下的 `config/app.config.json`，也可通过环境变量 `APP_CONFIG_PATH` 指定自定义绝对路径；修改配置文件后无需重启即可基于文件修改时间自动热加载。

---

## 3. 本地开发与轻量打包命令

### 安装依赖

```bash
npm install
```

### 本地开发

```bash
npm run dev
```

启动后访问 `http://localhost:3000`（首次使用前请先完成第 1 步建库与第 2 步配置）。

### 运行测试与类型检查

```bash
npm test
npx tsc --noEmit
```

### 生产构建与 Standalone 打包

```bash
npm run pack
```

该命令会依次执行 `npm run build`（`next build`）和 `node scripts/pack-standalone.mjs`，最终在项目根目录生成自包含部署目录 `dist-standalone/`，产物结构如下：

```text
dist-standalone/
├── server.js                      # Next.js Standalone 入口
├── package.json
├── node_modules/                  # 仅包含运行期最小依赖
├── .next/
│   └── static/                    # 前端静态资源
├── public/                        # 静态文件（若项目存在 public/）
├── config/
│   └── app.config.example.json    # 配置模板（绝不包含本地 app.config.json）
├── sql/
│   └── init.sql                   # 数据库初始化脚本
└── ecosystem.config.cjs           # PM2 配置文件
```

> 安全保障：打包脚本会显式排除本地私有的 `config/app.config.json`，防止开发机数据库密码或密钥被打包进发布产物。

---

## 4. 云服务器部署与后续增量更新（Node.js + PM2）

### 首次部署

1. **服务器准备**：安装 Node.js（建议 20 LTS 或以上）、PostgreSQL 与 PM2：
   ```bash
   npm install -g pm2
   ```
2. **初始化数据库**：使用包内的 `sql/init.sql` 在服务器或托管 PostgreSQL 中建表：
   ```bash
   psql -h <host> -U <user> -d <db> -f sql/init.sql
   ```
3. **上传部署包**：在本地执行 `npm run pack` 后，将 `dist-standalone/` 目录上传至服务器目标路径（例如 `/opt/pdca-workspace`）。
4. **创建线上配置文件**：在服务器 `/opt/pdca-workspace` 目录中复制配置模板并填写生产配置：
   ```bash
   cd /opt/pdca-workspace
   cp config/app.config.example.json config/app.config.json
   # 编辑 config/app.config.json，填入生产库密码、强 jwtSecret 与登录账号
   ```
5. **启动并托管进程**：
   ```bash
   cd /opt/pdca-workspace
   pm2 start ecosystem.config.cjs
   pm2 save
   pm2 startup
   ```
   `ecosystem.config.cjs` 默认配置应用名为 `pdca-workspace`、`script: 'server.js'`、`PORT: 3000`、`HOST: '0.0.0.0'`、`NODE_ENV: 'production'`。
6. **验证服务状态**：
   ```bash
   pm2 status
   curl http://127.0.0.1:3000/api/health
   # 返回 {"ok":true} 即表示服务正常启动
   ```

> 如需绑定域名与 HTTPS，可使用 Nginx 反向代理至 `http://127.0.0.1:3000`，并在 `config/app.config.json` 中将 `auth.cookieSecure` 设为 `true`。
>
> **安全提示（防登录限流绕过）**：未接入可信 CDN 时请在 Nginx 中显式配置 `proxy_set_header X-Forwarded-For $remote_addr;` 覆盖客户端伪造的请求头，并将 `3000` 端口绑定或防火墙限制为仅允许 `127.0.0.1` 访问，防止绕过反代直连端口或伪造请求头绕过按 IP 登录限流。

### 后续增量更新（秒级生效）

1. 在本地执行打包：
   ```bash
   npm run pack
   ```
2. 将本地新生成的十几 MB `dist-standalone/` 覆盖上传到服务器 `/opt/pdca-workspace`（由于 `dist-standalone/` 中**不包含** `config/app.config.json`，直接覆盖上传即可完整保留服务器上的线上 `config/app.config.json`）：
   ```bash
   rsync -av --delete --exclude='config/app.config.json' dist-standalone/ user@your-server:/opt/pdca-workspace/
   ```
   （若使用 SCP / SFTP 直接覆盖上传 `dist-standalone/` 内全部文件，同样不会覆盖线上已有的 `config/app.config.json`。）
3. 若本次更新包含数据库结构变更，先执行幂等 SQL（`psql -h <host> -U <user> -d <db> -f /opt/pdca-workspace/sql/init.sql`），随后在服务器执行平滑重载：
   ```bash
   pm2 reload pdca-workspace
   ```
   数秒内即可完成新版本切换，无需在服务器执行 `npm install` 或 `next build`。
