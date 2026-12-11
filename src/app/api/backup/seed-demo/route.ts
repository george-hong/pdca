import { requireApiUser } from '@/lib/auth'
import { formatLocalDate } from '@/lib/date'
import { buildDemoBackup } from '@/lib/demo-seed'
import { getRepository, isValidDateString, normalizeAndScopeBackup } from '@/lib/repository'

export const runtime = 'nodejs'

export async function POST(req: Request): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const rawText = await req.text()
  let date: string = formatLocalDate()

  if (rawText.trim().length > 0) {
    let parsed: unknown
    try {
      parsed = JSON.parse(rawText) as unknown
    } catch {
      return Response.json({ error: '请求体必须为合法 JSON' }, { status: 400 })
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: '请求体必须为 JSON 对象' }, { status: 400 })
    }
    const record = parsed as Record<string, unknown>
    if (record.date !== undefined) {
      if (!isValidDateString(record.date)) {
        return Response.json({ error: '字段 "date" 必须为合法的 YYYY-MM-DD 日期' }, { status: 400 })
      }
      date = record.date
    }
  }

  const demoPayload = normalizeAndScopeBackup(authResult.username, buildDemoBackup(date))
  await getRepository().replaceWithBackup(authResult.username, demoPayload)
  return Response.json({ ok: true, date }, { status: 200 })
}
