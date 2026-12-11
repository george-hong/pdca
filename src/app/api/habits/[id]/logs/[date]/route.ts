import { requireApiUser } from '@/lib/auth'
import {
  ValidationError,
  getRepository,
  isValidDateString,
  parseHabitLogInput,
} from '@/lib/repository'

export const runtime = 'nodejs'

interface HabitLogRouteContext {
  params: Promise<{ id: string; date: string }>
}

export async function PUT(req: Request, context: HabitLogRouteContext): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const { id, date } = await context.params
  if (!id || typeof id !== 'string') {
    return Response.json({ error: '缺少习惯 ID' }, { status: 400 })
  }
  if (!isValidDateString(date)) {
    return Response.json({ error: '日期参数必须为合法的 YYYY-MM-DD 格式' }, { status: 400 })
  }

  let body: unknown
  try {
    body = (await req.json()) as unknown
  } catch {
    return Response.json({ error: '请求体必须为合法 JSON' }, { status: 400 })
  }

  try {
    const entry = parseHabitLogInput(body)
    const updated = await getRepository().upsertHabitLog(authResult.username, id, date, entry)
    if (!updated) {
      return Response.json({ error: '习惯不存在' }, { status: 404 })
    }
    return Response.json({ log: updated }, { status: 200 })
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
