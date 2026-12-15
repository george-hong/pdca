import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadAppConfig, type AppConfig } from '@/lib/config'
import { LoginRateLimiter, getClientIp } from '@/lib/rate-limit'
import {
  SESSION_COOKIE_NAME,
  requireApiUser,
  signSessionToken,
  verifyAccountCredentials,
  verifySessionToken,
} from '@/lib/auth'
import { getDb } from '@/db'
import { POST as loginPost } from '@/app/api/auth/login/route'
import { POST as logoutPost } from '@/app/api/auth/logout/route'
import { GET as meGet } from '@/app/api/auth/me/route'
import { GET as healthGet } from '@/app/api/health/route'

function createSampleConfig(overrides?: {
  dbPassword?: string
  jwtSecret?: string
  cookieSecure?: boolean
  accounts?: Array<{ username: string; password: string }>
}): AppConfig {
  return {
    database: {
      host: '127.0.0.1',
      port: 5432,
      database: 'pdca_test',
      user: 'postgres',
      password: overrides?.dbPassword ?? 'pg_secret',
      ssl: false,
      maxConnections: 5,
    },
    auth: {
      jwtSecret: overrides?.jwtSecret ?? 'unit-test-jwt-secret-key-at-least-32-chars',
      sessionDays: 30,
      cookieSecure: overrides?.cookieSecure ?? false,
      accounts: overrides?.accounts ?? [
        {
          username: 'admin',
          password: 'initial-password-123',
        },
      ],
    },
  }
}

describe('Task 2: Runtime config hot-reload, account auth, rate limiting, DB pool & Auth APIs', () => {
  let tempDir: string
  let tempConfigPath: string
  const originalConfigEnv = process.env.APP_CONFIG_PATH

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'pdca-config-test-'))
    tempConfigPath = join(tempDir, 'app.config.json')
    writeFileSync(tempConfigPath, JSON.stringify(createSampleConfig(), null, 2), 'utf-8')
    process.env.APP_CONFIG_PATH = tempConfigPath
  })

  afterEach(() => {
    if (originalConfigEnv === undefined) {
      delete process.env.APP_CONFIG_PATH
    } else {
      process.env.APP_CONFIG_PATH = originalConfigEnv
    }
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('1. loadAppConfig reads config, caches by mtimeMs, and hot-reloads rotated password immediately when mtime updates', async () => {
    const firstLoad = loadAppConfig(tempConfigPath)
    const secondLoad = loadAppConfig(tempConfigPath)
    expect(firstLoad.database.database).toBe('pdca_test')
    expect(firstLoad.auth.accounts[0]?.username).toBe('admin')
    expect(secondLoad).toBe(firstLoad)

    expect(await verifyAccountCredentials('admin', 'initial-password-123')).toBe(true)
    expect(await verifyAccountCredentials('admin', 'rotated-password-456')).toBe(false)

    const updatedConfig = createSampleConfig({
      accounts: [{ username: 'admin', password: 'rotated-password-456' }],
    })
    writeFileSync(tempConfigPath, JSON.stringify(updatedConfig, null, 2), 'utf-8')
    const futureTime = new Date(Date.now() + 10_000)
    utimesSync(tempConfigPath, futureTime, futureTime)

    const reloaded = loadAppConfig(tempConfigPath)
    expect(reloaded).not.toBe(firstLoad)
    expect(reloaded.auth.accounts[0]?.password).toBe('rotated-password-456')

    expect(await verifyAccountCredentials('admin', 'rotated-password-456')).toBe(true)
    expect(await verifyAccountCredentials('admin', 'initial-password-123')).toBe(false)
  })

  it('validates required config fields and throws on malformed config', () => {
    const badPath = join(tempDir, 'invalid.config.json')
    writeFileSync(
      badPath,
      JSON.stringify({
        database: { host: '127.0.0.1', port: 5432, database: 'pdca', user: 'postgres', password: 'pw' },
        auth: { jwtSecret: '', sessionDays: 30, cookieSecure: false, accounts: [] },
      }),
      'utf-8'
    )
    expect(() => loadAppConfig(badPath)).toThrow()
  })

  it('2. verifyAccountCredentials supports constant-time plaintext (equal & unequal lengths without throwing) and $2a$/$2b$ bcrypt hashes', async () => {
    const hash2a = bcrypt.hashSync('bcrypt-secret-2a', 6)
    expect(hash2a.startsWith('$2a$') || hash2a.startsWith('$2b$')).toBe(true)
    const hash2b = hash2a.replace(/^\$2[aby]\$/, '$2b$')

    const config = createSampleConfig({
      accounts: [
        { username: 'plain_user', password: 'exact-plain-password' },
        { username: 'hash2a_user', password: hash2a },
        { username: 'hash2b_user', password: hash2b },
      ],
    })

    // Plaintext: equal length match, equal length mismatch, shorter, longer, empty, null-byte suffix, unknown user
    expect(await verifyAccountCredentials('plain_user', 'exact-plain-password', config)).toBe(true)
    expect(await verifyAccountCredentials('plain_user', 'exact-plain-passworX', config)).toBe(false)
    expect(await verifyAccountCredentials('plain_user', 'short', config)).toBe(false)
    expect(
      await verifyAccountCredentials('plain_user', 'a-much-longer-password-than-expected-value', config)
    ).toBe(false)
    expect(await verifyAccountCredentials('plain_user', '', config)).toBe(false)
    expect(await verifyAccountCredentials('plain_user', 'exact-plain-password\0', config)).toBe(false)
    expect(await verifyAccountCredentials('nonexistent', 'exact-plain-password', config)).toBe(false)

    // Bcrypt $2a$ and $2b$
    expect(await verifyAccountCredentials('hash2a_user', 'bcrypt-secret-2a', config)).toBe(true)
    expect(await verifyAccountCredentials('hash2a_user', 'wrong-secret', config)).toBe(false)
    expect(await verifyAccountCredentials('hash2b_user', 'bcrypt-secret-2a', config)).toBe(true)
    expect(await verifyAccountCredentials('hash2b_user', 'wrong-secret', config)).toBe(false)
  })

  it('3. signSessionToken & verifySessionToken issue and verify { username }, returning null on tampered signature or rotated jwtSecret', async () => {
    const configA = createSampleConfig({ jwtSecret: 'secret-alpha-key-for-signing-jwt-tokens' })
    const configB = createSampleConfig({ jwtSecret: 'secret-beta-key-after-secret-rotation!!' })

    const token = await signSessionToken('admin', configA)
    expect(typeof token).toBe('string')
    expect(token.split('.')).toHaveLength(3)

    const verified = await verifySessionToken(token, configA)
    expect(verified).toEqual({ username: 'admin' })

    // Tampered signature (flip first base64url char so all 6 bits map into byte 0)
    const parts = token.split('.')
    const firstChar = parts[2]?.[0] === 'A' ? 'B' : 'A'
    const tamperedToken = `${parts[0]}.${parts[1]}.${firstChar}${parts[2]?.slice(1)}`
    expect(await verifySessionToken(tamperedToken, configA)).toBeNull()

    // Malformed token
    expect(await verifySessionToken('not-a-jwt-token', configA)).toBeNull()

    // Changed jwtSecret
    expect(await verifySessionToken(token, configB)).toBeNull()

    // Removed account from config immediately invalidates an otherwise valid signed token
    const configWithoutAdmin = createSampleConfig({
      jwtSecret: 'secret-alpha-key-for-signing-jwt-tokens',
      accounts: [{ username: 'other_user', password: 'other-password-123' }],
    })
    expect(await verifySessionToken(token, configWithoutAdmin)).toBeNull()
  })

  it('3b. verifySessionToken immediately returns null after removing account from app.config.json', async () => {
    const token = await signSessionToken('admin')
    expect(await verifySessionToken(token)).toEqual({ username: 'admin' })

    const updatedConfig = createSampleConfig({
      accounts: [{ username: 'remaining_user', password: 'remaining-password-123' }],
    })
    writeFileSync(tempConfigPath, JSON.stringify(updatedConfig, null, 2), 'utf-8')
    const futureTime = new Date(Date.now() + 15_000)
    utimesSync(tempConfigPath, futureTime, futureTime)

    expect(await verifySessionToken(token)).toBeNull()
  })

  it('4. LoginRateLimiter blocks IP after 5 consecutive failures, unblocks after 15-minute window, and resets on success', () => {
    const limiter = new LoginRateLimiter()
    const ip = '203.0.113.42'
    const otherIp = '198.51.100.7'
    const baseNow = 1_700_000_000_000
    const fifteenMinutesMs = 15 * 60 * 1000

    for (let i = 1; i <= 4; i++) {
      limiter.recordFailure(ip, baseNow + i * 100)
      expect(limiter.isBlocked(ip, baseNow + i * 100)).toBe(false)
    }

    limiter.recordFailure(ip, baseNow + 500)
    expect(limiter.isBlocked(ip, baseNow + 500)).toBe(true)
    expect(limiter.isBlocked(otherIp, baseNow + 500)).toBe(false)

    // Still blocked just before 15 minutes from earliest failure in window
    expect(limiter.isBlocked(ip, baseNow + 100 + fifteenMinutesMs - 1)).toBe(true)

    // Unblocked once 15-minute window passes
    expect(limiter.isBlocked(ip, baseNow + 500 + fifteenMinutesMs)).toBe(false)

    // Reset clears failure counter immediately
    for (let i = 0; i < 5; i++) {
      limiter.recordFailure(ip, baseNow + 2_000_000)
    }
    expect(limiter.isBlocked(ip, baseNow + 2_000_000)).toBe(true)
    limiter.reset(ip)
    expect(limiter.isBlocked(ip, baseNow + 2_000_000)).toBe(false)
  })

  it('4b. LoginRateLimiter opportunistically prunes expired IPs above 1000 entries and enforces hard cap by evicting oldest IP', () => {
    const limiter = new LoginRateLimiter()
    const baseNow = 1_700_000_000_000
    const fifteenMinutesMs = 15 * 60 * 1000

    for (let i = 0; i < 1005; i++) {
      limiter.recordFailure(`10.0.${Math.floor(i / 250)}.${i % 250}`, baseNow)
    }
    expect(limiter.trackedIpCount).toBe(1005)

    // After the 15-minute window expires, recording a new failure prunes all 1005 stale IPs
    limiter.recordFailure('192.0.2.55', baseNow + fifteenMinutesMs + 1)
    expect(limiter.trackedIpCount).toBe(1)

    // Hard cap evicts oldest inserted Map key when full
    const cappedLimiter = new LoginRateLimiter(fifteenMinutesMs, 2, 3)
    cappedLimiter.recordFailure('198.51.100.1', baseNow)
    cappedLimiter.recordFailure('198.51.100.1', baseNow + 10)
    expect(cappedLimiter.isBlocked('198.51.100.1', baseNow + 20)).toBe(true)

    cappedLimiter.recordFailure('198.51.100.2', baseNow + 30)
    cappedLimiter.recordFailure('198.51.100.3', baseNow + 40)
    expect(cappedLimiter.trackedIpCount).toBe(3)

    // 4th distinct active IP triggers eviction of oldest key ('198.51.100.1')
    cappedLimiter.recordFailure('198.51.100.4', baseNow + 50)
    expect(cappedLimiter.trackedIpCount).toBe(3)
    expect(cappedLimiter.isBlocked('198.51.100.1', baseNow + 50)).toBe(false)
  })

  it('extracts client IP safely from x-forwarded-for, x-real-ip, or falls back to 127.0.0.1', () => {
    const reqForwarded = new Request('http://localhost/api/auth/login', {
      headers: { 'x-forwarded-for': ' 203.0.113.19 , 10.0.0.2 ' },
    })
    expect(getClientIp(reqForwarded)).toBe('203.0.113.19')

    const reqRealIp = new Request('http://localhost/api/auth/login', {
      headers: { 'x-real-ip': ' 198.51.100.22 ' },
    })
    expect(getClientIp(reqRealIp)).toBe('198.51.100.22')

    const reqFallback = new Request('http://localhost/api/auth/login')
    expect(getClientIp(reqFallback)).toBe('127.0.0.1')
  })

  it('manages lazy Drizzle singleton in getDb() and rebuilds pool when database config changes', () => {
    const db1 = getDb()
    const db2 = getDb()
    expect(db2).toBe(db1)

    const updatedDbConfig = createSampleConfig({ dbPassword: 'new_pg_password_rotated' })
    writeFileSync(tempConfigPath, JSON.stringify(updatedDbConfig, null, 2), 'utf-8')
    const futureTime = new Date(Date.now() + 20_000)
    utimesSync(tempConfigPath, futureTime, futureTime)

    const db3 = getDb()
    expect(db3).not.toBe(db1)
  })

  it('handles /api/health, /api/auth/login (with cookie flags & 429 rate-limit), /api/auth/me, requireApiUser, and /api/auth/logout', async () => {
    // GET /api/health
    const healthRes = await healthGet()
    expect(healthRes.status).toBe(200)
    expect(await healthRes.json()).toEqual({ ok: true })

    // Unauthenticated GET /api/auth/me & requireApiUser
    const unauthReq = new Request('http://localhost/api/auth/me')
    const unauthGuard = await requireApiUser(unauthReq)
    expect(unauthGuard instanceof Response).toBe(true)
    if (unauthGuard instanceof Response) {
      expect(unauthGuard.status).toBe(401)
    }
    const meUnauthRes = await meGet(unauthReq)
    expect(meUnauthRes.status).toBe(401)

    // Brute-force IP gets 401 x 5 then 429 on 6th attempt
    const bruteIp = '203.0.113.99'
    for (let i = 0; i < 5; i++) {
      const failRes = await loginPost(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': bruteIp,
          },
          body: JSON.stringify({ username: 'admin', password: 'wrong-password' }),
        })
      )
      expect(failRes.status).toBe(401)
    }

    const blockedRes = await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': bruteIp,
        },
        body: JSON.stringify({ username: 'admin', password: 'initial-password-123' }),
      })
    )
    expect(blockedRes.status).toBe(429)
    const blockedBody = (await blockedRes.json()) as { error?: string }
    expect(blockedBody.error).toContain('登录尝试过多，请 15 分钟后再试')

    // Valid login from clean IP issues HttpOnly session cookie
    const cleanIp = '203.0.113.100'
    const okRes = await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': cleanIp,
        },
        body: JSON.stringify({ username: 'admin', password: 'initial-password-123' }),
      })
    )
    expect(okRes.status).toBe(200)
    expect(await okRes.json()).toEqual({ ok: true, username: 'admin' })
    const setCookie = okRes.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`)
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toContain(`Max-Age=${30 * 86400}`)
    expect(setCookie).not.toContain('Secure')

    // Extract session cookie and call GET /api/auth/me
    const cookiePair = setCookie.split(';')[0] ?? ''
    const meOkRes = await meGet(
      new Request('http://localhost/api/auth/me', {
        headers: { cookie: cookiePair },
      })
    )
    expect(meOkRes.status).toBe(200)
    expect(await meOkRes.json()).toEqual({ username: 'admin' })

    // POST /api/auth/logout clears pdca_session cookie
    const logoutRes = await logoutPost()
    expect(logoutRes.status).toBe(200)
    expect(await logoutRes.json()).toEqual({ ok: true })
    const logoutCookie = logoutRes.headers.get('set-cookie') ?? ''
    expect(logoutCookie).toContain(`${SESSION_COOKIE_NAME}=`)
    expect(logoutCookie).toContain('Max-Age=0')

    // When cookieSecure is true in config, login and logout cookies include Secure attribute
    writeFileSync(
      tempConfigPath,
      JSON.stringify(createSampleConfig({ cookieSecure: true }), null, 2),
      'utf-8'
    )
    const futureTime = new Date(Date.now() + 30_000)
    utimesSync(tempConfigPath, futureTime, futureTime)

    const secureLoginRes = await loginPost(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.101',
        },
        body: JSON.stringify({ username: 'admin', password: 'initial-password-123' }),
      })
    )
    expect(secureLoginRes.status).toBe(200)
    expect(secureLoginRes.headers.get('set-cookie') ?? '').toContain('Secure')

    const secureLogoutRes = await logoutPost()
    expect(secureLogoutRes.headers.get('set-cookie') ?? '').toContain('Secure')
  })
})
