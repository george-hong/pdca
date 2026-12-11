import { buildClearSessionCookie } from '@/lib/auth'
import { loadAppConfig } from '@/lib/config'

export const runtime = 'nodejs'

export async function POST(): Promise<Response> {
  let cookieSecure = false
  try {
    cookieSecure = loadAppConfig().auth.cookieSecure
  } catch {
    cookieSecure = false
  }

  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearSessionCookie(cookieSecure),
      },
    }
  )
}
