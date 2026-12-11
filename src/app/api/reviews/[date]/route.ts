import { requireApiUser } from '@/lib/auth'
import {
  ValidationError,
  getRepository,
  isValidDateString,
  parseDailyReviewInput,
} from '@/lib/repository'

export const runtime = 'nodejs'

interface ReviewRouteContext {
  params: Promise<{ date: string }>
}

export async function PUT(req: Request, context: ReviewRouteContext): Promise<Response> {
  const authResult = await requireApiUser(req)
  if (authResult instanceof Response) {
    return authResult
  }

  const { date } = await context.params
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
    const reviewInput = parseDailyReviewInput(body)
    const review = await getRepository().upsertReview(authResult.username, date, reviewInput)
    return Response.json({ review }, { status: 200 })
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
