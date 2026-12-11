import { requireApiUser } from '@/lib/auth'
import { getRepository } from '@/lib/repository'

export const runtime = 'nodejs'

export async function GET(req: Request): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const payload = await getRepository().exportBackup(authResult.username)
  return Response.json(payload, { status: 200 })
}
