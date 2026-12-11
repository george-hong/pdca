import pg from 'pg'
import type { Pool as PgPool } from 'pg'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import * as schema from '@/db/schema'
import { loadAppConfig, type AppConfig } from '@/lib/config'

export type AppDatabase = NodePgDatabase<typeof schema>

interface CachedDbInstance {
  signature: string
  pool: PgPool
  db: AppDatabase
}

let cachedInstance: CachedDbInstance | null = null

function buildDbSignature(database: AppConfig['database']): string {
  return JSON.stringify({
    host: database.host,
    port: database.port,
    database: database.database,
    user: database.user,
    password: database.password,
    ssl: Boolean(database.ssl),
    maxConnections: database.maxConnections ?? 10,
  })
}

export function getDb(): AppDatabase {
  const { database } = loadAppConfig()
  const signature = buildDbSignature(database)

  if (cachedInstance && cachedInstance.signature === signature) {
    return cachedInstance.db
  }

  if (cachedInstance) {
    const retiringPool = cachedInstance.pool
    void retiringPool.end().catch(() => undefined)
  }

  const pool = new pg.Pool({
    host: database.host,
    port: database.port,
    database: database.database,
    user: database.user,
    password: database.password,
    ssl: database.ssl ?? false,
    max: database.maxConnections ?? 10,
  })

  const db = drizzle(pool, { schema })
  cachedInstance = { signature, pool, db }
  return db
}
