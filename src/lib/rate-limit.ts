const DEFAULT_WINDOW_MS = 15 * 60 * 1000
const DEFAULT_MAX_FAILURES = 5
const DEFAULT_PRUNE_THRESHOLD = 1000
const DEFAULT_MAX_TRACKED_IPS = 10000

export class LoginRateLimiter {
  private readonly windowMs: number
  private readonly maxFailures: number
  private readonly maxTrackedIps: number
  private readonly failureTimestamps = new Map<string, number[]>()

  constructor(
    windowMs: number = DEFAULT_WINDOW_MS,
    maxFailures: number = DEFAULT_MAX_FAILURES,
    maxTrackedIps: number = DEFAULT_MAX_TRACKED_IPS
  ) {
    this.windowMs = windowMs
    this.maxFailures = maxFailures
    this.maxTrackedIps = Math.max(1, maxTrackedIps)
  }

  get trackedIpCount(): number {
    return this.failureTimestamps.size
  }

  private pruneExpiredEntries(now: number): void {
    for (const [key, timestamps] of this.failureTimestamps.entries()) {
      const active = timestamps.filter((timestamp) => now - timestamp < this.windowMs)
      if (active.length === 0) {
        this.failureTimestamps.delete(key)
      } else if (active.length !== timestamps.length) {
        this.failureTimestamps.set(key, active)
      }
    }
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
    if (this.failureTimestamps.size > DEFAULT_PRUNE_THRESHOLD) {
      this.pruneExpiredEntries(now)
    }

    const active = this.pruneAndGetActive(ip, now)
    active.push(now)

    if (!this.failureTimestamps.has(ip) && this.failureTimestamps.size >= this.maxTrackedIps) {
      const oldestKey = this.failureTimestamps.keys().next().value
      if (oldestKey !== undefined) {
        this.failureTimestamps.delete(oldestKey)
      }
    }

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
