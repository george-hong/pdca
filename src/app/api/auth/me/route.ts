import { requireApiUser } from '@/lib/auth'

export const runtime = 'nodejs'

export async function GET(req: Request): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }
  return Response.json({ username: authResult.username }, { status: 200 })
}
