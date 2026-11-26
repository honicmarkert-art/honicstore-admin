import { withAdmin, adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/security -> admin accounts (with 2FA status) and the latest admin / sign-in events. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: admins }, { data: events }] = await Promise.all([
    db.from('profiles').select('id, full_name, email, is_active').eq('is_admin', true),
    db.from('security_events').select('user_id, event_type, resource_type, resource_id, ip_address, success, details, created_at').like('event_type', 'ADMIN_%').order('created_at', { ascending: false }).limit(150),
  ])
  const list = await Promise.all((admins || []).map(async (a) => {
    let twoFactor = false
    let lastSignIn: string | null = null
    try {
      const { data } = await db.auth.admin.mfa.listFactors({ userId: a.id })
      twoFactor = !!data?.factors?.some((f) => f.status === 'verified')
      lastSignIn = (await db.auth.admin.getUserById(a.id)).data.user?.last_sign_in_at || null
    } catch { /* ignore */ }
    return { ...a, twoFactor, lastSignIn }
  }))
  const names = new Map(list.map((a) => [a.id, a.full_name || a.email || 'Admin']))
  const dayAgo = Date.now() - 864e5
  return adminJson({
    admins: list,
    failedLast24h: (events || []).filter((e) => /FAILED|DENIED/.test(e.event_type) && new Date(e.created_at).getTime() > dayAgo).length,
    events: (events || []).map((e) => ({ ...e, who: e.user_id ? names.get(e.user_id) || 'Someone' : '-', ip_address: e.ip_address ? String(e.ip_address).replace(/\.\d+$/, '.x') : null })),
  })
})
