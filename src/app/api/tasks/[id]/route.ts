import { requireApiUser } from '@/lib/auth'
import { ValidationError, getRepository, parseUpdateTaskPatch } from '@/lib/repository'

export const runtime = 'nodejs'

interface TaskRouteContext {
  params: Promise<{ id: string }>
}

export async function PATCH(req: Request, context: TaskRouteContext): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const { id } = await context.params
  if (!id || typeof id !== 'string') {
    return Response.json({ error: '缺少任务 ID' }, { status: 400 })
  }

  let body: unknown
  try {
    body = (await req.json()) as unknown
  } catch {
    return Response.json({ error: '请求体必须为合法 JSON' }, { status: 400 })
  }

  try {
    const patch = parseUpdateTaskPatch(body)
    const updated = await getRepository().updateTask(authResult.username, id, patch)
    if (!updated) {
      return Response.json({ error: '任务不存在' }, { status: 404 })
    }
    return Response.json({ task: updated }, { status: 200 })
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}

export async function DELETE(req: Request, context: TaskRouteContext): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const { id } = await context.params
  if (!id || typeof id !== 'string') {
    return Response.json({ error: '缺少任务 ID' }, { status: 400 })
  }

  const deleted = await getRepository().deleteTask(authResult.username, id)
  if (!deleted) {
    return Response.json({ error: '任务不存在' }, { status: 404 })
  }
  return Response.json({ ok: true }, { status: 200 })
}
