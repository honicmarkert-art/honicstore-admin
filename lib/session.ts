/**
 * Admin session (server only). Separate from the shop session on purpose:
 *  - its own cookie ("honic_admin"), httpOnly (page scripts can't read it), SameSite=Strict, Secure in
 *    production, 8 hours max;
 *  - a shopper session can never act as an admin session and vice versa.
 * Access needs ALL of: valid Supabase user, profiles.is_admin, active account, and a verified
 * two-factor code (aal2) unless ADMIN_REQUIRE_MFA=false (local testing only).
 */
import { createHmac, timingSafeEqual } from 'crypto'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/lib/supabase-server'
import type { AdminRole } from '@/lib/roles'

export const ADMIN_COOKIE = 'honic_admin'
const MAX_AGE = 8 * 60 * 60
const secure = () => process.env.NODE_ENV === 'production'

export async function adminSupabase() {
  const store = await cookies()
  const opts = { httpOnly: true, secure: secure(), sameSite: 'strict' as const, path: '/', maxAge: MAX_AGE }
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { name: ADMIN_COOKIE, ...opts },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: { name: string; value: string; options?: Record<string, unknown> }[]) => {
        // read-only in server components; route handlers persist refreshed tokens
        try { list.forEach(({ name, value, options }) => store.set(name, value, { ...options, ...opts, maxAge: value ? MAX_AGE : 0 })) } catch { /* ignore */ }
      },
    },
  })
}

export const mfaRequired = () => process.env.ADMIN_REQUIRE_MFA !== 'false'

/** documents: may use the documents area (owners always; staff when an owner allowed it) */
export type AdminProfile = { id: string; full_name: string | null; email: string | null; role: AdminRole; documents: boolean; finance: boolean }
export type AdminContext =
  | { status: 'ok'; user: User; profile: AdminProfile }
  | { status: 'signed_out'; reason?: 'idle' | 'expired' }
  | { status: 'forbidden' | 'inactive' }
  | { status: 'mfa_enroll' | 'mfa_verify'; user: User }

/*
 * Limits enforced on the server (not only in the browser):
 *  - SESSION: 8 hours from the last password / two-step check. Refreshing tokens does NOT extend it.
 *  - IDLE: 2 hours without any admin request. Tracked in a signed, httpOnly cookie that every
 *    admin API call renews (route handlers can write cookies; page renders only read it).
 */
const SESSION_SECONDS = MAX_AGE
const IDLE_SECONDS = 2 * 60 * 60
const SEEN_COOKIE = 'honic_admin_seen'
const seenKey = () => createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || 'missing').update('honic-admin-idle-v1').digest()
const sign = (v: string) => createHmac('sha256', seenKey()).update(v).digest('base64url')

function readSeen(value: string | undefined, userId: string): number | null {
  const [ts, mac] = String(value || '').split('.')
  if (!ts || !mac || !/^\d{10}$/.test(ts)) return null
  const want = Buffer.from(sign(`${userId}:${ts}`))
  const got = Buffer.from(mac)
  return want.length === got.length && timingSafeEqual(want, got) ? Number(ts) : null
}

/** Renew the idle timer (call from route handlers after a successful admin check or sign-in). */
export async function touchAdminSeen(userId: string) {
  const now = Math.floor(Date.now() / 1000)
  try {
    (await cookies()).set(SEEN_COOKIE, `${now}.${sign(`${userId}:${now}`)}`, { httpOnly: true, secure: secure(), sameSite: 'strict', path: '/', maxAge: MAX_AGE })
  } catch { /* read-only during page renders */ }
}
export async function clearAdminSeen() {
  try { (await cookies()).set(SEEN_COOKIE, '', { httpOnly: true, secure: secure(), sameSite: 'strict', path: '/', maxAge: 0 }) } catch { /* ignore */ }
}

export async function getAdminContext(): Promise<AdminContext> {
  const supabase = await adminSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { status: 'signed_out' }
  const { data: p } = await getSupabaseClient().from('profiles').select('id, full_name, email, is_admin, is_active').eq('id', user.id).maybeSingle()
  if (!p?.is_admin) return { status: 'forbidden' }
  if (p.is_active === false) return { status: 'inactive' }
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (mfaRequired() && aal?.currentLevel !== 'aal2') return { status: aal?.nextLevel === 'aal2' ? 'mfa_verify' : 'mfa_enroll', user }

  const now = Math.floor(Date.now() / 1000)
  // 8-hour limit counted from the strongest check done in this session (two-step code, else password)
  const methods = (aal?.currentAuthenticationMethods || []).filter((m): m is { method: string; timestamp: number } => typeof m === 'object' && m !== null)
  const strong = (m: { method: string }) => m.method === 'totp' || (!mfaRequired() && m.method === 'password')
  const checkedAt = Math.max(0, ...methods.filter(strong).map((m) => Number(m.timestamp) || 0))
  if (!checkedAt || now - checkedAt > SESSION_SECONDS) return { status: 'signed_out', reason: 'expired' }
  // idle limit: no admin request for 2 hours
  const seen = readSeen((await cookies()).get(SEEN_COOKIE)?.value, user.id)
  if (seen == null || now - seen > IDLE_SECONDS) return { status: 'signed_out', reason: 'idle' }

  // role: owner or staff; an admin with no role row gets staff (least access)
  const { data: r } = await getSupabaseClient().from('admin_roles').select('role, can_documents, can_project_finance').eq('user_id', user.id).maybeSingle()
  const role: AdminRole = r?.role === 'owner' ? 'owner' : 'staff'
  const documents = role === 'owner' || r?.can_documents === true
  const finance = role === 'owner' || r?.can_project_finance === true
  return { status: 'ok', user, profile: { id: p.id, full_name: p.full_name, email: p.email || user.email || null, role, documents, finance } }
}

/** Optional IP allowlist: ADMIN_ALLOWED_IPS="1.2.3.4,5.6.7.8" (empty = any IP). */
export function ipAllowed(ip: string | null) {
  const list = (process.env.ADMIN_ALLOWED_IPS || '').split(',').map((s) => s.trim()).filter(Boolean)
  return list.length === 0 || (!!ip && list.includes(ip))
}
