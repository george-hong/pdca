import { buildSessionCookie, signSessionToken, verifyAccountCredentials } from '@/lib/auth'
import { loadAppConfig } from '@/lib/config'
import { getClientIp, loginRateLimiter } from '@/lib/rate-limit'

export const runtime = 'nodejs'

export async function POST(req: Request): Promise<Response> {
  const ip = getClientIp(req)
  if (loginRateLimiter.isBlocked(ip)) {
    return Response.json({ error: '登录尝试过多，请 15 分钟后再试' }, { status: 429 })
  }

  let body: unknown
  try {
    body = (await req.json()) as unknown
  } catch {
    return Response.json({ error: '请求体必须为合法 JSON' }, { status: 400 })
  }

  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const username = typeof record.username === 'string' ? record.username.trim() : ''
  const password = typeof record.password === 'string' ? record.password : ''

  const config = loadAppConfig()
  const verified =
    username.length > 0 &&
    password.length > 0 &&
    (await verifyAccountCredentials(username, password, config))

  if (!verified) {
    loginRateLimiter.recordFailure(ip)
    return Response.json({ error: '账号或密码错误' }, { status: 401 })
  }

  loginRateLimiter.reset(ip)
  const token = await signSessionToken(username, config)

  return Response.json(
    { ok: true, username },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildSessionCookie(token, config),
      },
    }
  )
}
