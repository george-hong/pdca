import { timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { loadAppConfig, type AppConfig } from '@/lib/config'

export const SESSION_COOKIE_NAME = 'pdca_session'

const BCRYPT_PREFIX_PATTERN = /^\$2[aby]\$\d{2}\$/

function isBcryptHash(value: string): boolean {
  return BCRYPT_PREFIX_PATTERN.test(value)
}

function safeComparePlaintext(input: string, expected: string): boolean {
  const inputBuf = Buffer.from(input, 'utf-8')
  const expectedBuf = Buffer.from(expected, 'utf-8')
  const maxLen = Math.max(inputBuf.length, expectedBuf.length, 1)

  const paddedInput = Buffer.alloc(maxLen)
  const paddedExpected = Buffer.alloc(maxLen)
  inputBuf.copy(paddedInput)
  expectedBuf.copy(paddedExpected)

  const bytesEqual = timingSafeEqual(paddedInput, paddedExpected)
  return bytesEqual && inputBuf.length === expectedBuf.length
}

function extractCookieValue(cookieHeader: string | null, cookieName: string): string | null {
  if (!cookieHeader) {
    return null
  }
  const segments = cookieHeader.split(';')
  for (const segment of segments) {
    const eqIndex = segment.indexOf('=')
    if (eqIndex === -1) {
      continue
    }
    const name = segment.slice(0, eqIndex).trim()
    if (name === cookieName) {
      const rawValue = segment.slice(eqIndex + 1).trim()
      if (!rawValue) {
        return null
      }
      try {
        return decodeURIComponent(rawValue)
      } catch {
        return rawValue
      }
    }
  }
  return null
}

export async function verifyAccountCredentials(
  username: string,
  password: string,
  config?: AppConfig
): Promise<boolean> {
  if (!username || typeof password !== 'string') {
    return false
  }
  const appConfig = config ?? loadAppConfig()
  const account = appConfig.auth.accounts.find((item) => safeComparePlaintext(item.username, username))
  if (!account) {
    return false
  }

  if (isBcryptHash(account.password)) {
    try {
      return await bcrypt.compare(password, account.password)
    } catch {
      return false
    }
  }

  return safeComparePlaintext(password, account.password)
}

export async function signSessionToken(username: string, config?: AppConfig): Promise<string> {
  const appConfig = config ?? loadAppConfig()
  const secretKey = new TextEncoder().encode(appConfig.auth.jwtSecret)
  const issuedAt = Math.floor(Date.now() / 1000)
  const expiresAt = issuedAt + Math.max(1, Math.floor(appConfig.auth.sessionDays * 86400))

  return new SignJWT({ username })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(username)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(secretKey)
}

export async function verifySessionToken(
  token: string,
  config?: AppConfig
): Promise<{ username: string } | null> {
  if (!token || typeof token !== 'string') {
    return null
  }
  const appConfig = config ?? loadAppConfig()
  try {
    const secretKey = new TextEncoder().encode(appConfig.auth.jwtSecret)
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ['HS256'] })
    const username =
      typeof payload.username === 'string' && payload.username.length > 0
        ? payload.username
        : typeof payload.sub === 'string' && payload.sub.length > 0
          ? payload.sub
          : null
    if (!username) {
      return null
    }
    const accountExists = appConfig.auth.accounts.some((item) =>
      safeComparePlaintext(item.username, username)
    )
    return accountExists ? { username } : null
  } catch {
    return null
  }
}

export async function getSessionUser(): Promise<{ username: string } | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!token) {
    return null
  }
  return verifySessionToken(token)
}

export async function requireApiUser(req: Request): Promise<{ username: string } | Response> {
  const token = extractCookieValue(req.headers.get('cookie'), SESSION_COOKIE_NAME)
  if (!token) {
    return Response.json({ error: '未登录或会话已过期' }, { status: 401 })
  }
  const user = await verifySessionToken(token)
  if (!user) {
    return Response.json({ error: '未登录或会话已过期' }, { status: 401 })
  }
  return user
}

export function buildSessionCookie(token: string, config: AppConfig): string {
  const maxAge = Math.max(1, Math.floor(config.auth.sessionDays * 86400))
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`,
  ]
  if (config.auth.cookieSecure) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildClearSessionCookie(cookieSecure: boolean = false): string {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0']
  if (cookieSecure) {
    parts.push('Secure')
  }
  return parts.join('; ')
}
