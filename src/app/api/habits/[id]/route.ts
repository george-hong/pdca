import { requireApiUser } from '@/lib/auth'
import { getRepository } from '@/lib/repository'

export const runtime = 'nodejs'

interface HabitRouteContext {
  params: Promise<{ id: string }>
}

export async function DELETE(req: Request, context: HabitRouteContext): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const { id } = await context.params
  if (!id || typeof id !== 'string') {
    return Response.json({ error: '缺少习惯 ID' }, { status: 400 })
  }

  const deleted = await getRepository().deleteHabit(authResult.username, id)
  if (!deleted) {
    return Response.json({ error: '习惯不存在' }, { status: 404 })
  }
  return Response.json({ ok: true }, { status: 200 })
}
