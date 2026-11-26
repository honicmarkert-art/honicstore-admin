import { NextRequest } from 'next/server'
import { enhancedRateLimit } from '@/lib/enhanced-rate-limit'
import { clientIp } from '@/lib/client-ip'
import { getSupabaseClient } from '@/lib/supabase-server'
import { adminSupabase, ipAllowed, touchAdminSeen } from '@/lib/session'
import { adminError, adminJson } from '@/lib/route'
import { z } from '@/lib/zod'
import { sendSecurityAlertEmail } from '@/lib/user-email-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Two-step verification for admins (authenticator app, TOTP).
 *  { action: 'enroll' }                    -> QR code + secret for a new authenticator (first time)
 *  { action: 'verify', factorId, code }    -> checks the 6-digit code; the session becomes aal2
 * Needs the password step first (an admin session at aal1).
 */
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('enroll') }),
  z.object({ action: z.literal('verify'), factorId: z.string().min(10).max(100), code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') }),
])

export async function POST(request: NextRequest) {
  const limit = await enhancedRateLimit(request)
  if (!limit.allowed) return adminError('Too many attempts. Try again later.', 429)
  if (!ipAllowed(clientIp(request))) return adminError('Admin access is not allowed from this network.', 403)
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return adminError(parsed.error.issues[0]?.message || 'Invalid request')

  const supabase = await adminSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return adminError('Please sign in again.', 401)
  const { data: p } = await getSupabaseClient().from('profiles').select('is_admin, is_active').eq('id', user.id).maybeSingle()
  if (!p?.is_admin || p.is_active === false) return adminError('Admins only.', 403)
  const log = (type: string, success: boolean) => getSupabaseClient().from('security_events').insert({ user_id: user.id, event_type: type, resource_type: 'admin_auth', ip_address: clientIp(request) || null, user_agent: (request.headers.get('user-agent') || '').slice(0, 300), success, details: {} })

  if (parsed.data.action === 'enroll') {
    const { data: factors } = await supabase.auth.mfa.listFactors()
    if (factors?.totp?.some((f) => f.status === 'verified')) return adminError('An authenticator is already set up. Enter its code.', 409)
    // remove unfinished set-ups first
    for (const f of factors?.all || []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Honic admin ${new Date().toISOString().slice(0, 10)}`, issuer: 'Honic Admin' })
    if (error || !data) return adminError('Could not start two-step set-up. Please try again.', 500)
    await log('ADMIN_MFA_ENROLL_STARTED', true)
    return adminJson({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }

  const { factorId, code } = parsed.data
  // is this the first code for a NEW authenticator (finishing set-up) rather than a normal sign-in?
  const { data: before } = await supabase.auth.mfa.listFactors()
  const isNewDevice = (before?.all || []).some((f) => f.id === factorId && f.status === 'unverified')
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
  if (error) {
    await log('ADMIN_MFA_FAILED', false)
    return adminError('That code is not right. Check the time on your phone and try again.', 401)
  }
  if (isNewDevice) {
    await log('ADMIN_MFA_ENROLLED', true)
    // always tell the account owner: if someone else set up an authenticator with a stolen password, they find out at once
    const to = user.email
    if (to) {
      const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')
      await sendSecurityAlertEmail(to, {
        alertType: 'New authenticator added to your admin account',
        activity: 'An authenticator app was just set up for two-step sign-in to the Honic admin dashboard.',
        ipAddress: clientIp(request) || undefined,
        timestamp: new Date().toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short' }) + ' (EAT)',
        actionTaken: 'If this was not you, change your password now and ask a developer to remove the authenticator in Supabase (Authentication → Users → MFA).',
        supportUrl: `${site}/contact`,
      }).catch(() => null)
    }
  }
  await log('ADMIN_LOGIN_OK', true)
  await touchAdminSeen(user.id)
  return adminJson({ ok: true })
}
