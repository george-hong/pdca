import { requireApiUser } from '@/lib/auth'
import { formatLocalDate } from '@/lib/date'
import { getRepository, isValidDateString } from '@/lib/repository'

export const runtime = 'nodejs'

export async function GET(req: Request): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(req.url)
  const rawDate = url.searchParams.get('date')
  const date = rawDate ?? formatLocalDate()

  if (!isValidDateString(date)) {
    return Response.json({ error: '参数 date 必须为合法的 YYYY-MM-DD 日期' }, { status: 400 })
  }

  const workspace = await getRepository().getWorkspace(authResult.username, date)
  return Response.json(workspace, { status: 200 })
}
