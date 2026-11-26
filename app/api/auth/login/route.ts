import { NextRequest } from 'next/server'
import { enhancedRateLimit } from '@/lib/enhanced-rate-limit'
import { clientIp } from '@/lib/client-ip'
import { getSupabaseClient } from '@/lib/supabase-server'
import { adminSupabase, ipAllowed, mfaRequired, touchAdminSeen } from '@/lib/session'
import { adminError, adminJson } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST { email, password } -> admin password step. Next: two-step verification (enroll or verify). */
const Body = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(200) })

async function logEvent(type: string, request: NextRequest, userId: string | null, success: boolean, details: Record<string, unknown>) {
  try {
    await getSupabaseClient().from('security_events').insert({ user_id: userId, event_type: type, resource_type: 'admin_auth', ip_address: clientIp(request) || null, user_agent: (request.headers.get('user-agent') || '').slice(0, 300), success, details })
  } catch { /* ignore */ }
}

export async function POST(request: NextRequest) {
  const limit = await enhancedRateLimit(request)
  if (!limit.allowed) return adminError('Too many attempts. Try again later.', 429)
  if (!ipAllowed(clientIp(request))) return adminError('Admin access is not allowed from this network.', 403)
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return adminError('Enter your email and password.')
  const { email, password } = parsed.data

  const supabase = await adminSupabase()
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.toLowerCase(), password })
  if (error || !data.user) {
    await logEvent('ADMIN_LOGIN_FAILED', request, null, false, { email: email.toLowerCase() })
    return adminError('Wrong email or password.', 401) // same answer for every failure
  }
  const { data: p } = await getSupabaseClient().from('profiles').select('is_admin, is_active').eq('id', data.user.id).maybeSingle()
  if (!p?.is_admin || p.is_active === false) {
    await supabase.auth.signOut({ scope: 'local' }) // never end their shop sessions elsewhere
    await logEvent('ADMIN_LOGIN_DENIED', request, data.user.id, false, { reason: !p?.is_admin ? 'not admin' : 'inactive' })
    return adminError('Wrong email or password.', 401)
  }
  await logEvent('ADMIN_LOGIN_PASSWORD_OK', request, data.user.id, true, {})
  if (!mfaRequired()) { await touchAdminSeen(data.user.id); return adminJson({ next: 'done' }) }
  const { data: factors } = await supabase.auth.mfa.listFactors()
  const verified = factors?.totp?.find((f) => f.status === 'verified')
  return adminJson(verified ? { next: 'verify', factorId: verified.id } : { next: 'enroll' })
}
