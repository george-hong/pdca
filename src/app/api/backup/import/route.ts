import { requireApiUser } from '@/lib/auth'
import { ValidationError, getRepository, normalizeAndScopeBackup } from '@/lib/repository'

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

  try {
    const normalized = normalizeAndScopeBackup(authResult.username, body)
    await getRepository().replaceWithBackup(authResult.username, normalized)
    return Response.json(
      {
        ok: true,
        tasksCount: normalized.tasks.length,
        habitsCount: normalized.habits.length,
        reviewsCount: Object.keys(normalized.reviews).length,
      },
      { status: 200 }
    )
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
