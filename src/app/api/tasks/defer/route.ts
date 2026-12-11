import { requireApiUser } from '@/lib/auth'
import { getRepository, isValidDateString } from '@/lib/repository'

export const runtime = 'nodejs'

export async function POST(req: Request): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  let body: unknown
  try {
    body = (await req.json()) as unknown
  } catch {
    return Response.json({ error: '请求体必须为合法 JSON' }, { status: 400 })
  }

  const date =
    typeof body === 'object' && body !== null && !Array.isArray(body) && 'date' in body
      ? body.date
      : undefined

  if (!isValidDateString(date)) {
    return Response.json({ error: '字段 "date" 必须为合法的 YYYY-MM-DD 日期' }, { status: 400 })
  }

  const result = await getRepository().deferUnfinishedTasks(authResult.username, date)
  return Response.json({ ok: true, ...result }, { status: 200 })
}
