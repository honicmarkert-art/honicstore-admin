/**
 * Rate limits for the admin app. Shared across server instances through Upstash Redis (same Redis as
 * the shop, but every key starts with "ratelimit:admin:" so the two apps never share a counter);
 * falls back to memory when Upstash is not set.
 */
import { NextRequest } from 'next/server'
import { logger } from '@/lib/logger'
import { clientIp } from '@/lib/client-ip'

type Rule = { windowMs: number; max: number; blockMs: number }
const RULES: [string, Rule][] = [
  // sign-in and two-step codes are tight (guessing); normal dashboard work is generous
  ['/api/auth/login', { windowMs: 15 * 60_000, max: 5, blockMs: 60 * 60_000 }],
  ['/api/auth/mfa', { windowMs: 15 * 60_000, max: 10, blockMs: 60 * 60_000 }],
  ['/api/upload', { windowMs: 60_000, max: 40, blockMs: 5 * 60_000 }],
  ['/api/invoices/assist', { windowMs: 60_000, max: 15, blockMs: 5 * 60_000 }], // paid AI calls
  ['/api/invoices/assets', { windowMs: 60_000, max: 30, blockMs: 5 * 60_000 }],
  ['/api/', { windowMs: 60_000, max: 240, blockMs: 5 * 60_000 }],
]
const DEFAULT: Rule = { windowMs: 60_000, max: 240, blockMs: 5 * 60_000 }
const rule = (path: string) => RULES.find(([p]) => path.startsWith(p))?.[1] || DEFAULT
const group = (path: string) => RULES.find(([p]) => path.startsWith(p))?.[0] || 'other'

const URL = process.env.UPSTASH_REDIS_REST_URL
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN

async function redis(cmd: string[]): Promise<unknown> {
  const res = await fetch(URL!, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), cache: 'no-store' })
  if (!res.ok) throw new Error(`Upstash ${res.status}`)
  const body = (await res.json()) as { result?: unknown; error?: string }
  if (body.error) throw new Error(body.error)
  return body.result
}

type Result = { allowed: boolean; reason?: string; retryAfter?: number }
const memory = new Map<string, { count: number; reset: number; blockedUntil?: number }>()

function inMemory(key: string, r: Rule): Result {
  const now = Date.now()
  const e = memory.get(key)
  if (e?.blockedUntil && now < e.blockedUntil) return { allowed: false, reason: 'Too many requests', retryAfter: Math.ceil((e.blockedUntil - now) / 1000) }
  if (!e || now > e.reset) { memory.set(key, { count: 1, reset: now + r.windowMs }); return { allowed: true } }
  e.count++
  if (e.count > r.max) { e.blockedUntil = now + r.blockMs; e.count = 0; return { allowed: false, reason: 'Too many requests', retryAfter: Math.ceil(r.blockMs / 1000) } }
  return { allowed: true }
}

/** Counts per visitor IP and endpoint group (all of /api/... shares one budget). */
export async function enhancedRateLimit(request: NextRequest): Promise<Result> {
  const path = request.nextUrl.pathname
  const r = rule(path)
  const key = `ratelimit:admin:${group(path)}:${clientIp(request) || 'unknown'}`
  if (!URL || !TOKEN) return inMemory(key, r)
  try {
    if (Number(await redis(['EXISTS', `${key}:blocked`])) === 1) {
      const ttl = Number(await redis(['PTTL', `${key}:blocked`]))
      return { allowed: false, reason: 'Too many requests', retryAfter: Math.max(1, Math.ceil((ttl > 0 ? ttl : r.blockMs) / 1000)) }
    }
    const count = Number(await redis(['INCR', `${key}:window`]))
    if (count === 1) await redis(['PEXPIRE', `${key}:window`, String(r.windowMs)])
    if (count > r.max) {
      await redis(['SET', `${key}:blocked`, '1', 'PX', String(r.blockMs)])
      return { allowed: false, reason: 'Too many requests', retryAfter: Math.ceil(r.blockMs / 1000) }
    }
    return { allowed: true }
  } catch {
    logger.warn('Admin rate limit: Upstash unavailable, using memory')
    return inMemory(key, r)
  }
}

/** For the System page: which backend is in use and whether it answers. */
export async function getRateLimitBackendStatus(): Promise<{ backend: 'upstash' | 'memory'; configured: boolean; healthy: boolean }> {
  if (!URL || !TOKEN) return { backend: 'memory', configured: false, healthy: true }
  try { await redis(['PING']); return { backend: 'upstash', configured: true, healthy: true } }
  catch { return { backend: 'upstash', configured: true, healthy: false } }
}
