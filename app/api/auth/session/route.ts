import { adminSupabase, clearAdminSeen, getAdminContext, touchAdminSeen } from '@/lib/session'
import { adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET -> who is signed in to the admin area (also refreshes the session cookie). */
export async function GET() {
  const ctx = await getAdminContext()
  if (ctx.status === 'mfa_verify') {
    // signed in with the password already: tell the sign-in page which authenticator to ask for
    const { data } = await (await adminSupabase()).auth.mfa.listFactors()
    return adminJson({ status: ctx.status, factorId: data?.totp?.find((f) => f.status === 'verified')?.id || null }, 401)
  }
  if (ctx.status === 'signed_out' && ctx.reason) {
    await (await adminSupabase()).auth.signOut({ scope: 'local' }).catch(() => null)
    await clearAdminSeen()
    return adminJson({ status: 'signed_out', reason: ctx.reason }, 401)
  }
  if (ctx.status !== 'ok') return adminJson({ status: ctx.status }, ctx.status === 'signed_out' || ctx.status === 'mfa_enroll' ? 401 : 403)
  await touchAdminSeen(ctx.user.id)
  return adminJson({ status: 'ok', name: ctx.profile.full_name, email: ctx.profile.email })
}
