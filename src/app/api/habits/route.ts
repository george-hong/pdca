import { requireApiUser } from '@/lib/auth'
import { ValidationError, getRepository, parseCreateHabitInput } from '@/lib/repository'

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
    const input = parseCreateHabitInput(body)
    const habit = await getRepository().createHabit(authResult.username, input)
    return Response.json({ habit }, { status: 201 })
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
