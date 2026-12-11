import { readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface AppConfig {
  database: {
    host: string
    port: number
    database: string
    user: string
    password: string
    ssl?: boolean
    maxConnections?: number
  }
  auth: {
    jwtSecret: string
    sessionDays: number
    cookieSecure: boolean
    accounts: Array<{ username: string; password: string }>
  }
}

interface CachedConfigEntry {
  mtimeMs: number
  config: AppConfig
}

const configCache = new Map<string, CachedConfigEntry>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid AppConfig: "${fieldName}" must be a non-empty string`)
  }
  return value
}

function parseAndValidateConfig(raw: unknown): AppConfig {
  if (!isRecord(raw)) {
    throw new Error('Invalid AppConfig: root value must be a JSON object')
  }

  const rawDb = raw.database
  if (!isRecord(rawDb)) {
    throw new Error('Invalid AppConfig: "database" section is required')
  }

  const host = assertNonEmptyString(rawDb.host, 'database.host')
  if (typeof rawDb.port !== 'number' || !Number.isInteger(rawDb.port) || rawDb.port <= 0 || rawDb.port > 65535) {
    throw new Error('Invalid AppConfig: "database.port" must be an integer between 1 and 65535')
  }
  const database = assertNonEmptyString(rawDb.database, 'database.database')
  const user = assertNonEmptyString(rawDb.user, 'database.user')
  if (typeof rawDb.password !== 'string') {
    throw new Error('Invalid AppConfig: "database.password" must be a string')
  }
  if (rawDb.ssl !== undefined && typeof rawDb.ssl !== 'boolean') {
    throw new Error('Invalid AppConfig: "database.ssl" must be a boolean when provided')
  }
  if (
    rawDb.maxConnections !== undefined &&
    (typeof rawDb.maxConnections !== 'number' ||
      !Number.isInteger(rawDb.maxConnections) ||
      rawDb.maxConnections <= 0)
  ) {
    throw new Error('Invalid AppConfig: "database.maxConnections" must be a positive integer when provided')
  }

  const rawAuth = raw.auth
  if (!isRecord(rawAuth)) {
    throw new Error('Invalid AppConfig: "auth" section is required')
  }

  const jwtSecret = assertNonEmptyString(rawAuth.jwtSecret, 'auth.jwtSecret')
  if (typeof rawAuth.sessionDays !== 'number' || !Number.isFinite(rawAuth.sessionDays) || rawAuth.sessionDays <= 0) {
    throw new Error('Invalid AppConfig: "auth.sessionDays" must be a positive number')
  }
  if (typeof rawAuth.cookieSecure !== 'boolean') {
    throw new Error('Invalid AppConfig: "auth.cookieSecure" must be a boolean')
  }
  if (!Array.isArray(rawAuth.accounts) || rawAuth.accounts.length === 0) {
    throw new Error('Invalid AppConfig: "auth.accounts" must be a non-empty array')
  }

  const accounts = rawAuth.accounts.map((item, idx) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid AppConfig: "auth.accounts[${idx}]" must be an object`)
    }
    const username = assertNonEmptyString(item.username, `auth.accounts[${idx}].username`)
    const password = assertNonEmptyString(item.password, `auth.accounts[${idx}].password`)
    return { username, password }
  })

  const databaseConfig: AppConfig['database'] = {
    host,
    port: rawDb.port,
    database,
    user,
    password: rawDb.password,
  }
  if (rawDb.ssl !== undefined) {
    databaseConfig.ssl = rawDb.ssl
  }
  if (rawDb.maxConnections !== undefined) {
    databaseConfig.maxConnections = rawDb.maxConnections
  }

  return {
    database: databaseConfig,
    auth: {
      jwtSecret,
      sessionDays: rawAuth.sessionDays,
      cookieSecure: rawAuth.cookieSecure,
      accounts,
    },
  }
}

export function loadAppConfig(customPath?: string): AppConfig {
  const candidatePath = customPath ?? process.env.APP_CONFIG_PATH ?? join(process.cwd(), 'config/app.config.json')
  const resolvedPath = resolve(candidatePath)

  let mtimeMs: number
  try {
    mtimeMs = statSync(resolvedPath).mtimeMs
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Failed to read runtime config at "${resolvedPath}" (${reason}). Copy config/app.config.example.json to config/app.config.json first.`
    )
  }

  const cached = configCache.get(resolvedPath)
  if (cached && cached.mtimeMs === mtimeMs) {
    return cached.config
  }

  const fileContent = readFileSync(resolvedPath, 'utf-8')
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(fileContent) as unknown
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to parse JSON in "${resolvedPath}": ${reason}`)
  }

  const validated = parseAndValidateConfig(parsedJson)
  configCache.set(resolvedPath, { mtimeMs, config: validated })
  return validated
}
