/**
 * Wrapper for every /api/* route (server only):
 *   rate limit -> same-site check on changes -> IP allowlist -> admin + 2FA session -> handler
 *   -> no-store / noindex headers. Handlers call ctx.audit() for every change (security_events).
 */
import { NextRequest, NextResponse } from 'next/server'
import type { ZodType } from 'zod'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/lib/supabase-server'
import { enhancedRateLimit } from '@/lib/enhanced-rate-limit'
import { clientIp } from '@/lib/client-ip'
import { adminSupabase, getAdminContext, ipAllowed, touchAdminSeen, clearAdminSeen, type AdminProfile } from '@/lib/session'
import { documentsApi, financeApi, ownerOnlyApi } from '@/lib/roles'

export type AdminCtx<P = Record<string, string>> = {
  request: NextRequest
  user: User
  profile: AdminProfile
  db: SupabaseClient
  params: P
  audit: (action: string, details?: Record<string, unknown> & { resourceType?: string; resourceId?: string | number }) => Promise<void>
}

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
export const adminJson = (data: unknown, status = 200) => NextResponse.json(data, { status, headers })
export const adminError = (error: string, status = 400) => NextResponse.json({ error }, { status, headers })

/** Same-site check for changes (blocks cross-site form posts / CSRF). */
function sameSite(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || ''
  const origin = request.headers.get('origin') || request.headers.get('referer') || ''
  try { return !!origin && new URL(origin).host === host } catch { return false }
}

export function withAdmin<P = Record<string, string>>(handler: (ctx: AdminCtx<P>) => Promise<Response>) {
  return async (request: NextRequest, context: { params: Promise<P> }) => {
    const limit = await enhancedRateLimit(request)
    if (!limit.allowed) return adminError('Too many requests. Please wait a moment.', 429)
    if (request.method !== 'GET' && !sameSite(request)) return adminError('Blocked: request did not come from the admin site.', 403)
    const ip = clientIp(request)
    if (!ipAllowed(ip)) return adminError('Admin access is not allowed from this network.', 403)

    const ctx = await getAdminContext()
    if (ctx.status === 'signed_out') {
      if (ctx.reason) { await (await adminSupabase()).auth.signOut({ scope: 'local' }).catch(() => null); await clearAdminSeen() }
      return adminError(ctx.reason === 'idle' ? 'Signed out after 2 hours without activity.' : ctx.reason === 'expired' ? 'Session ended (8 hours). Please sign in again.' : 'Please sign in.', 401)
    }
    if (ctx.status === 'mfa_enroll' || ctx.status === 'mfa_verify') return adminError('Two-step verification needed.', 401)
    if (ctx.status !== 'ok') return adminError('Admins only.', 403)
    if (ctx.profile.role !== 'owner' && ownerOnlyApi(request.nextUrl.pathname, request.method)) return adminError('Only an owner can do this.', 403)
    // the project invoice list (Project finance → Invoices) is also open to accounts allowed project finance
    const projectList = ctx.profile.finance && request.method === 'GET' && request.nextUrl.pathname === '/api/documents' && request.nextUrl.searchParams.get('scope') === 'project'
    if (!ctx.profile.documents && !projectList && documentsApi(request.nextUrl.pathname)) return adminError('Documents are not switched on for your account. Ask an owner.', 403)
    if (!ctx.profile.finance && financeApi(request.nextUrl.pathname)) return adminError('Project finance is not switched on for your account. Ask an owner.', 403)

    await touchAdminSeen(ctx.user.id)
    const db = getSupabaseClient()
    const params = ((await context?.params) || {}) as P
    const audit: AdminCtx['audit'] = async (action, details = {}) => {
      const { resourceType, resourceId, ...rest } = details
      try {
        await db.from('security_events').insert({
          user_id: ctx.user.id, event_type: `ADMIN_${action}`, resource_type: resourceType || null,
          resource_id: resourceId != null ? String(resourceId) : null, ip_address: ip || null,
          user_agent: (request.headers.get('user-agent') || '').slice(0, 300), success: true, details: { ...rest, role: ctx.profile.role },
        })
      } catch { /* never block the action on logging */ }
    }
    try {
      const res = await handler({ request, user: ctx.user, profile: ctx.profile, db, params, audit })
      Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v))
      return res
    } catch (error) {
      console.error('[admin api]', request.nextUrl.pathname, error instanceof Error ? error.message : error)
      return adminError('Something went wrong. Please try again.', 500)
    }
  }
}

/** Parse a JSON body with a zod schema; returns [data, errorResponse]. */
export async function readBody<T>(request: NextRequest, schema: ZodType<T>): Promise<[T | null, Response | null]> {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const i = parsed.error.issues[0]
    const where = i?.path?.length ? `${i.path.map(String).join('.')}: ` : ''
    return [null, adminError(i ? `${where}${i.message}` : 'Check the fields')]
  }
  return [parsed.data, null]
}
