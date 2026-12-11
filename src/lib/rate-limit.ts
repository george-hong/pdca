const DEFAULT_WINDOW_MS = 15 * 60 * 1000
const DEFAULT_MAX_FAILURES = 5

export class LoginRateLimiter {
  private readonly windowMs: number
  private readonly maxFailures: number
  private readonly failureTimestamps = new Map<string, number[]>()

  constructor(windowMs: number = DEFAULT_WINDOW_MS, maxFailures: number = DEFAULT_MAX_FAILURES) {
    this.windowMs = windowMs
    this.maxFailures = maxFailures
  }

  private pruneAndGetActive(ip: string, now: number): number[] {
    const existing = this.failureTimestamps.get(ip)
    if (!existing || existing.length === 0) {
      return []
    }
    const active = existing.filter((timestamp) => now - timestamp < this.windowMs)
    if (active.length === 0) {
      this.failureTimestamps.delete(ip)
      return []
    }
    if (active.length !== existing.length) {
      this.failureTimestamps.set(ip, active)
    }
    return active
  }

  isBlocked(ip: string, now: number = Date.now()): boolean {
    return this.pruneAndGetActive(ip, now).length >= this.maxFailures
  }

  recordFailure(ip: string, now: number = Date.now()): void {
    const active = this.pruneAndGetActive(ip, now)
    active.push(now)
    this.failureTimestamps.set(ip, active)
  }

  reset(ip: string): void {
    this.failureTimestamps.delete(ip)
  }
}

export const loginRateLimiter = new LoginRateLimiter()

export function getClientIp(req: Request): string {
  const forwardedFor = req.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim()
    if (firstIp) {
      return firstIp
    }
  }

  const realIp = req.headers.get('x-real-ip')?.trim()
  if (realIp) {
    return realIp
  }

  return '127.0.0.1'
}
